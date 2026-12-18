import "server-only";
import { and, asc, desc, eq, gt, gte, inArray, isNotNull, notInArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { requireAdmin, requireUser } from "@/lib/auth/server";
import { EMPTY_ADDRESS, LOW_STOCK, orderNumber, type AdminOrder, type Order } from "@/lib/catalog";
import { formatPrice } from "@/lib/utils";
import { getAllProducts } from "./catalog";

// Orders are read fresh (never cached): they're per-user or admin-only, and change with every status update.

type OrderRow = typeof s.orders.$inferSelect;

/** Rows → the UI's Order shape, with items (+ product slug for links) and the event timeline. */
async function hydrate(rows: OrderRow[]): Promise<AdminOrder[]> {
  if (!rows.length) return [];
  const ids = rows.map((o) => o.id);
  const [items, events] = await Promise.all([
    db
      .select({ item: s.orderItems, slug: s.products.slug })
      .from(s.orderItems)
      .leftJoin(s.products, eq(s.products.id, s.orderItems.productId))
      .where(inArray(s.orderItems.orderId, ids))
      .orderBy(asc(s.orderItems.id)),
    db.select().from(s.orderEvents).where(inArray(s.orderEvents.orderId, ids)).orderBy(asc(s.orderEvents.createdAt), asc(s.orderEvents.id)),
  ]);
  return rows.map((o) => ({
    id: String(o.id),
    number: orderNumber(o.id),
    date: o.createdAt.toISOString(),
    status: o.status,
    items: items
      .filter((r) => r.item.orderId === o.id)
      .map(({ item, slug }) => ({
        slug: slug ?? "",
        name: item.name,
        image: item.imageUrl,
        options: item.options ?? undefined,
        unitPriceMnt: item.unitPriceMnt,
        qty: item.qty,
      })),
    subtotalMnt: o.subtotalMnt,
    shippingMnt: o.shippingMnt,
    taxMnt: o.taxMnt,
    discountMnt: o.discountMnt,
    totalMnt: o.totalMnt,
    refundedMnt: o.refundedMnt,
    carrier: o.carrier ?? undefined,
    trackingNumber: o.trackingNumber ?? undefined,
    events: events
      .filter((e) => e.orderId === o.id)
      .map((e) => ({ status: e.status, at: e.createdAt.toISOString(), note: e.note ?? undefined, actor: e.actor })),
    customer: { name: o.shippingAddress?.name || o.email, email: o.email },
    shippingAddress: o.shippingAddress ?? EMPTY_ADDRESS,
    payment: o.paymentMethod ?? "QPay",
  }));
}

/* ---------- Customer ---------- */

// Shoppers see placed orders plus a pending one whose stock hold is still running ("Төлбөр үргэлжлүүлэх").
// Abandoned attempts (pending past the hold, or released → cancelled without payment) stay hidden.
const placed = or(
  notInArray(s.orders.status, ["pending", "cancelled"]),
  and(eq(s.orders.status, "pending"), gt(s.orders.holdExpiresAt, sql`now()`)),
);

export async function getMyOrders(): Promise<AdminOrder[]> {
  const user = await requireUser();
  return hydrate(await db.select().from(s.orders).where(and(eq(s.orders.userId, user.id), placed)).orderBy(desc(s.orders.createdAt)));
}

/** Ownership-checked: someone else's order id reads as "not found". */
export async function getMyOrder(id: string): Promise<AdminOrder | undefined> {
  const user = await requireUser();
  const n = Number(id);
  if (!Number.isSafeInteger(n)) return undefined;
  const rows = await db.select().from(s.orders).where(and(eq(s.orders.id, n), eq(s.orders.userId, user.id), placed));
  return (await hydrate(rows))[0];
}

/** For the stylist chat: the signed-in shopper's orders, or none. */
export async function getOrdersFor(userId: string): Promise<Order[]> {
  return hydrate(await db.select().from(s.orders).where(and(eq(s.orders.userId, userId), placed)).orderBy(desc(s.orders.createdAt)).limit(10));
}

/* ---------- Admin ---------- */

// ponytail: loads every order for the client-side table (fine for a few thousand); paginate in SQL past that.
export async function getAdminOrders() {
  await requireAdmin();
  return hydrate(await db.select().from(s.orders).orderBy(desc(s.orders.createdAt)));
}

export async function getAdminOrder(id: string) {
  await requireAdmin();
  const n = Number(id);
  return Number.isSafeInteger(n) ? loadOrder(n) : undefined;
}

/** No auth check: for trusted server code only (Stripe webhook, confirmation emails). */
export async function loadOrder(id: number) {
  return (await hydrate(await db.select().from(s.orders).where(eq(s.orders.id, id))))[0];
}

const DAY = 86_400_000;
// Business days are Ulaanbaatar days (UTC+8), matching the SQL grouping below.
const ubDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ulaanbaatar", year: "numeric", month: "2-digit", day: "2-digit" });
const isoDay = (d: Date) => ubDay.format(d);
// Money that actually came in: paid orders onward, minus refunds.
const counted = sql`${s.orders.status} not in ('pending', 'cancelled')`;

export async function getDashboard() {
  await requireAdmin();
  const since = new Date(Date.now() - 90 * DAY);
  const [daily, top, recent, failures, catalog] = await Promise.all([
    db
      .select({
        day: sql<string>`to_char(${s.orders.createdAt} at time zone 'Asia/Ulaanbaatar', 'YYYY-MM-DD')`,
        orders: sql<number>`count(*)::int`,
        revenueMnt: sql<number>`coalesce(sum(${s.orders.totalMnt} - ${s.orders.refundedMnt}), 0)::bigint`.mapWith(Number),
      })
      .from(s.orders)
      .where(and(gte(s.orders.createdAt, since), counted))
      .groupBy(sql`1`),
    db
      .select({
        id: s.orderItems.productId,
        units: sql<number>`sum(${s.orderItems.qty})::bigint`.mapWith(Number),
        revenueMnt: sql<number>`sum(${s.orderItems.qty}::bigint * ${s.orderItems.unitPriceMnt})`.mapWith(Number),
      })
      .from(s.orderItems)
      .innerJoin(s.orders, eq(s.orders.id, s.orderItems.orderId))
      .where(and(gte(s.orders.createdAt, new Date(Date.now() - 30 * DAY)), counted, isNotNull(s.orderItems.productId)))
      .groupBy(s.orderItems.productId)
      .orderBy(sql`3 desc`)
      .limit(5),
    db.select().from(s.orders).orderBy(desc(s.orders.createdAt)).limit(6).then(hydrate),
    db.select().from(s.paymentEvents).where(isNotNull(s.paymentEvents.error)).orderBy(desc(s.paymentEvents.processedAt)).limit(5),
    getAllProducts(),
  ]);

  // Dense 90-day series (days without orders are zero), oldest first.
  const byDay = new Map(daily.map((d) => [d.day, d]));
  const revenueSeries = Array.from({ length: 90 }, (_, i) => {
    const date = isoDay(new Date(Date.now() - (89 - i) * DAY));
    return { date, orders: byDay.get(date)?.orders ?? 0, revenueMnt: byDay.get(date)?.revenueMnt ?? 0 };
  });

  const products = catalog.products;
  const lowStock = products
    .flatMap((p) => p.variants.map((v) => ({ ...v, productId: p.id, productSlug: p.slug, productName: p.name, image: p.image })))
    .filter((v) => v.stock <= v.lowStockThreshold)
    .sort((a, b) => a.stock - b.stock);
  const topProducts = top.flatMap((t) => {
    const p = products.find((x) => x.id === t.id);
    return p ? [{ id: p.id, name: p.name, image: p.image, units: t.units, revenueMnt: t.revenueMnt }] : [];
  });

  // Last 30 days vs the 30 before.
  const sum = (rows: typeof revenueSeries, k: "orders" | "revenueMnt") => rows.reduce((n, r) => n + r[k], 0);
  const pct = (now: number, before: number) => (before ? Math.round(((now - before) / before) * 1000) / 10 : null);
  const [last, prev] = [revenueSeries.slice(-30), revenueSeries.slice(-60, -30)];
  const rev = [sum(last, "revenueMnt"), sum(prev, "revenueMnt")];
  const cnt = [sum(last, "orders"), sum(prev, "orders")];
  const aov = [cnt[0] ? rev[0] / cnt[0] : 0, cnt[1] ? rev[1] / cnt[1] : 0];
  const kpis = [
    { label: "Revenue", hint: "Last 30 days", value: formatPrice(rev[0]), delta: pct(rev[0], rev[1]) },
    { label: "Orders", hint: "Last 30 days", value: cnt[0].toLocaleString("en-US"), delta: pct(cnt[0], cnt[1]) },
    { label: "Avg. order value", hint: "Last 30 days", value: formatPrice(Math.round(aov[0])), delta: pct(aov[0], aov[1]) },
    { label: "Low stock", hint: `Variants at or under ${LOW_STOCK}`, value: String(lowStock.length), delta: null },
  ];

  return {
    kpis,
    revenueSeries,
    topProducts,
    lowStock,
    recentOrders: recent,
    webhookFailures: failures.map((f) => ({ id: String(f.id), type: `${f.source} · ${f.type}${f.invoiceId ? ` · ${f.invoiceId}` : ""}`, error: f.error!, at: f.processedAt.toISOString() })),
  };
}
