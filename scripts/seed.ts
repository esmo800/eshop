// Loads the catalog, reviews and ~3 months of orders.
//   npm run db:seed                      first load (refuses if products exist)
//   npm run db:seed -- --reset           wipe app tables first (never touches neon_auth)
//   npm run db:seed -- --catalog-only    categories/products/variants/media only (the only mode allowed in production)
// Deterministic: a fixed PRNG seed and a fixed "now" (start of today in Ulaanbaatar, or SEED_NOW=ISO) give the
// same database on every run of the same day. Plain Node (type stripping): explicit .ts imports, no "@/" aliases.
// Never sends email: seeded customers use @example.com and confirmationSentAt is pre-filled.
import { Pool } from "@neondatabase/serverless";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as s from "../src/db/schema.ts";
import { CARRIERS, categories, customers, myOrders, otherOrders, ownerAddress, products, reviewAuthors, reviewTemplates } from "../src/db/seed-data.ts";
import { UB } from "../src/lib/address-data.ts";
import { FREE_SHIPPING_UB_MNT, HOLD_MINUTES, SHIPPING, vatIncluded } from "../src/lib/config.ts";

type Status = s.OrderStatus;
type Method = s.ShippingMethod;

const args = new Set(process.argv.slice(2));
const catalogOnly = args.has("--catalog-only");
const isProduction = process.env.VERCEL_ENV === "production" || process.env.NODE_ENV === "production";
if (isProduction && !catalogOnly) {
  throw new Error("Refusing to seed reviews and orders into production. Use --catalog-only.");
}

const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL_UNPOOLED (or DATABASE_URL) is not set — add it to .env.local");
const pool = new Pool({ connectionString: url });
const db = drizzle({ client: pool, schema: s });

// Deterministic PRNG (mulberry32) so every seed produces the same store.
let seed = 42;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const UB_OFFSET = 8 * HOUR; // Asia/Ulaanbaatar is UTC+8 (no DST)

/** Start of today in Ulaanbaatar, as a UTC timestamp. */
const NOW = process.env.SEED_NOW ? Date.parse(process.env.SEED_NOW) : Math.floor((Date.now() + UB_OFFSET) / DAY) * DAY - UB_OFFSET;
if (!Number.isFinite(NOW)) throw new Error("SEED_NOW must be an ISO date");

function shippingFor(method: Method, subtotal: number) {
  if (method === "ub_standard" && subtotal >= FREE_SHIPPING_UB_MNT) return 0;
  return SHIPPING[method].mnt;
}

const tracking = (carrier: string, phone: string) =>
  carrier === "Өөрийн жолооч" ? phone : carrier === "Монгол Шуудан" ? `RR${String(Math.floor(rand() * 1e9)).padStart(9, "0")}MN` : `MS-${Math.floor(rand() * 1e8)}`;

async function main() {
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(s.products);
  if (count > 0 && !args.has("--reset")) {
    throw new Error(`Database already has ${count} products. Re-run with --reset to wipe app data (never touches neon_auth).`);
  }
  // App tables only. neon_auth.* is Neon Auth's and is never truncated.
  await db.execute(sql`truncate categories, products, product_variants, product_media, carts, cart_items, wishlist_items,
    orders, order_items, order_events, reviews, ai_usage, payments, payment_events, refunds, ebarimt_receipts, admin_alerts
    restart identity cascade`);

  /* ---------- Catalog ---------- */
  const catRows = await db
    .insert(s.categories)
    .values(categories.map((c, i) => ({ slug: c.slug, name: c.name, description: c.blurb, imageUrl: c.image, position: i })))
    .returning();
  const catId = new Map(catRows.map((c) => [c.slug, c.id]));

  const catalogAt = new Date(NOW - 120 * DAY);
  const productRows = await db
    .insert(s.products)
    .values(
      products.map((p, i) => ({
        slug: p.slug,
        name: p.name,
        description: p.description,
        highlights: p.highlights,
        categoryId: catId.get(p.category)!,
        brand: "Maison Studio",
        tags: [...(p.isNew ? ["new-arrival"] : []), ...(p.compareAtMnt ? ["sale"] : [])],
        specs: p.specs,
        colors: p.colors ?? [],
        status: "active" as const,
        position: i,
        createdAt: catalogAt,
        updatedAt: catalogAt,
      })),
    )
    .returning({ id: s.products.id, slug: s.products.slug });
  const productId = new Map(productRows.map((p) => [p.slug, p.id]));

  // One variant per color × size; the product's stock is spread across them, sold-out sizes get 0.
  // SKUs stay Latin: product initials + colour number + size (e.g. MCS-C2-M).
  const variantValues = products.flatMap((p) => {
    const colors = p.colors?.map((c) => c.name) ?? [null];
    const sizes = p.sizes ?? [null];
    const combos = colors.flatMap((color, ci) => sizes.map((size) => ({ color, size, ci })));
    const initials = p.slug.split("-").map((w) => w[0]).join("").toUpperCase();
    return combos.map(({ color, size, ci }, i) => ({
      productId: productId.get(p.slug)!,
      sku: [initials, color ? `C${ci + 1}` : null, size].filter(Boolean).join("-"),
      color,
      size,
      priceMnt: p.priceMnt,
      compareAtMnt: p.compareAtMnt ?? null,
      stock: size && p.soldOutSizes?.includes(size) ? 0 : Math.max(1, Math.round(p.stock / combos.length) + ((i * 3) % 4) - 1),
      position: i,
    }));
  });
  const variantRows = await db.insert(s.productVariants).values(variantValues).returning();
  const variantFor = (slug: string, options?: string) => {
    const [a, b] = options?.split(" · ") ?? [];
    const pid = productId.get(slug)!;
    const vs = variantRows.filter((v) => v.productId === pid);
    return vs.find((v) => (v.color ?? undefined) === a && (v.size ?? undefined) === b) ?? vs.find((v) => v.color === a || v.size === a) ?? vs[0];
  };

  await db.insert(s.productMedia).values(
    products.flatMap((p) => [
      ...p.gallery.map((url, i) => ({ productId: productId.get(p.slug)!, url, alt: p.name, position: i })),
      ...(p.video ? [{ productId: productId.get(p.slug)!, type: "video" as const, url: p.video, alt: `${p.name} — өрөөнд`, position: p.gallery.length }] : []),
    ]),
  );

  if (catalogOnly) {
    console.log(`Seeded catalog only: ${catRows.length} categories, ${productRows.length} products, ${variantRows.length} variants.`);
    return;
  }

  /* ---------- Reviews (sample content), then denormalize the rating onto products ---------- */
  const reviewValues = products.flatMap((p, pi) =>
    Array.from({ length: 3 + (pi % 4) }, (_, i) => {
      const t = reviewTemplates[(pi + i) % reviewTemplates.length];
      return {
        productId: productId.get(p.slug)!,
        authorName: reviewAuthors[(pi * 3 + i) % reviewAuthors.length],
        rating: rand() < 0.75 ? 5 : rand() < 0.8 ? 4 : 3,
        title: t.title,
        body: t.body,
        createdAt: new Date(NOW - Math.floor(rand() * 120) * DAY - Math.floor(rand() * 20) * HOUR),
      };
    }),
  );
  await db.insert(s.reviews).values(reviewValues);
  await db.execute(sql`update products p set rating_avg = r.avg, rating_count = r.n
    from (select product_id, round(avg(rating)::numeric, 1)::real as avg, count(*)::int as n from reviews group by product_id) r
    where r.product_id = p.id`);

  /* ---------- Orders ---------- */
  const owner = (
    await db.execute<{ id: string; name: string; email: string }>(
      sql`select id, name, email from neon_auth."user" order by (role = 'admin') desc, "createdAt", id limit 1`,
    )
  ).rows[0];

  type Line = { slug: string; qty: number; options?: string };
  type Draft = {
    at: number;
    status: Status;
    userId: string | null;
    email: string;
    address: s.Address;
    method: Method;
    lines: Line[];
    refundedMnt?: number;
    carrier?: string;
    trackingNumber?: string;
    ebarimt?: { type: s.EbarimtType; regNo?: string };
    events?: { status: Status; at: string; note?: string }[];
  };
  const drafts: Draft[] = [];

  if (owner) {
    for (const o of myOrders) {
      drafts.push({
        at: Date.parse(o.events[0].at) - 3 * MIN,
        status: o.status,
        userId: owner.id,
        email: owner.email,
        address: { name: owner.name, ...ownerAddress },
        method: o.shippingMethod ?? "ub_standard",
        lines: o.items,
        refundedMnt: o.refundedMnt,
        carrier: o.carrier,
        trackingNumber: o.trackingNumber,
        events: o.events,
      });
    }
  } else console.warn("No Neon Auth user yet: skipping the owner's orders. Sign in once, then re-seed with --reset.");

  otherOrders.forEach(([at, status, name, phone, address, lines, opts = {}], i) => {
    drafts.push({
      at: Date.parse(at),
      status,
      userId: null,
      email: `customer${String(i + 1).padStart(2, "0")}@example.com`,
      address: { name, phone, ...address },
      method: opts.shippingMethod ?? (address.region === UB ? "ub_standard" : "rural"),
      lines: lines.map(([slug, qty, options]) => ({ slug, qty, options })),
      refundedMnt: opts.refundedMnt,
      carrier: opts.carrier,
      trackingNumber: opts.trackingNumber,
    });
  });

  // History behind the dashboard: ~2-4 orders a day for 90 days, busier on weekends.
  const active = products.filter((p) => p.slug !== "terra-vase-trio");
  for (let daysAgo = 90; daysAgo >= 1; daysAgo--) {
    const dayStart = NOW - daysAgo * DAY;
    const weekend = [0, 6].includes(new Date(dayStart + UB_OFFSET).getUTCDay());
    const n = Math.round((1.5 + rand() * 2.5) * (weekend ? 1.3 : 1));
    for (let k = 0; k < n; k++) {
      const ci = Math.floor(rand() * customers.length);
      const [name, address] = customers[ci];
      const phone = `9${String(1000000 + Math.floor(rand() * 8999999))}`;
      const lines = Array.from({ length: 1 + Math.floor(rand() * rand() * 3) }, () => {
        const p = pick(active);
        const color = p.colors ? pick(p.colors).name : undefined;
        const size = p.sizes ? pick(p.sizes.filter((x) => !p.soldOutSizes?.includes(x))) : undefined;
        return { slug: p.slug, qty: rand() < 0.85 ? 1 : 2, options: [color, size].filter(Boolean).join(" · ") || undefined };
      });
      const r = rand();
      const status: Status =
        daysAgo > 7 ? (r < 0.04 ? "refunded" : r < 0.07 ? "cancelled" : "delivered") : daysAgo > 3 ? (r < 0.5 ? "delivered" : "shipped") : r < 0.5 ? "shipped" : "processing";
      const rural = address.region !== UB;
      const method: Method = rural ? "rural" : rand() < 0.12 ? "ub_express" : "ub_standard";
      const carrier = rural ? pick(["Монгол Шуудан", "Хүргэлтийн компани"] as const) : pick(CARRIERS);
      const shipped = ["shipped", "delivered"].includes(status);
      drafts.push({
        at: dayStart + 2 * HOUR + Math.floor(rand() * 14 * HOUR), // 10:00–24:00 Ulaanbaatar time
        status,
        userId: null,
        email: `shopper${String(ci + 1).padStart(2, "0")}@example.com`,
        address: { name, phone, ...address },
        method,
        lines,
        carrier: shipped ? carrier : undefined,
        trackingNumber: shipped ? tracking(carrier, phone) : undefined,
        ebarimt: rand() < 0.08 ? { type: "business", regNo: String(2000000 + Math.floor(rand() * 7999999)) } : undefined,
      });
    }
  }
  drafts.sort((a, b) => a.at - b.at); // ids grow with time

  const FLOW: Record<Status, Status[]> = {
    pending: ["pending"],
    paid: ["paid"],
    processing: ["paid", "processing"],
    shipped: ["paid", "processing", "shipped"],
    delivered: ["paid", "processing", "shipped", "delivered"],
    cancelled: ["pending", "cancelled"],
    refunded: ["paid", "processing", "refunded"],
    partially_refunded: ["paid", "processing", "shipped", "delivered", "partially_refunded"],
  };
  const ACTOR: Record<Status, string> = {
    pending: "Customer",
    paid: "QPay",
    processing: "Store",
    shipped: "Store",
    delivered: "Store",
    cancelled: "System",
    refunded: "Store",
    partially_refunded: "Store",
  };
  const NOTE: Partial<Record<Status, string>> = { cancelled: "Төлбөр хийгдээгүй тул захиалга цуцлагдаж, нөөц буцав" };
  const OFFSETS = [0, 5, 26, 74, 120];
  const PAID = new Set<Status>(["paid", "processing", "shipped", "delivered", "refunded", "partially_refunded"]);

  const built = drafts.map((d) => {
    const items = d.lines.map((l) => {
      const v = variantFor(l.slug, l.options);
      const p = products.find((x) => x.slug === l.slug)!;
      const image = p.colors?.find((c) => c.name === v.color)?.image ?? p.image;
      const options = [v.color, v.size].filter(Boolean).join(" · ") || null;
      return { productId: v.productId, variantId: v.id, name: p.name, sku: v.sku, options, imageUrl: image, unitPriceMnt: v.priceMnt, qty: l.qty };
    });
    const subtotal = items.reduce((sum, it) => sum + it.unitPriceMnt * it.qty, 0);
    const shipping = shippingFor(d.method, subtotal);
    const total = subtotal + shipping;
    const events =
      d.events ?? FLOW[d.status].map((st, i) => ({ status: st, at: new Date(d.at + (st === "cancelled" ? HOLD_MINUTES * MIN : OFFSETS[i] * HOUR)).toISOString(), note: NOTE[st] }));
    const paidAt = PAID.has(d.status) ? new Date(Date.parse(events[0].at)) : null;
    const refunded = d.status === "refunded" ? total : (d.refundedMnt ?? 0);
    return {
      order: {
        userId: d.userId,
        email: d.email,
        phone: d.address.phone,
        status: d.status,
        subtotalMnt: subtotal,
        shippingMnt: shipping,
        taxMnt: vatIncluded(total),
        discountMnt: 0,
        totalMnt: total,
        refundedMnt: refunded,
        shippingAddress: d.address,
        shippingMethod: d.method,
        paymentMethod: "QPay",
        carrier: d.carrier ?? null,
        trackingNumber: d.trackingNumber ?? null,
        holdExpiresAt: new Date(d.at + HOLD_MINUTES * MIN),
        ebarimtType: d.ebarimt?.type ?? "citizen",
        ebarimtRegNo: d.ebarimt?.regNo ?? null,
        confirmationSentAt: paidAt,
        createdAt: new Date(d.at),
        updatedAt: new Date(Date.parse(events.at(-1)!.at)),
      },
      items,
      events: events.map((e) => ({ status: e.status, note: e.note ?? null, actor: ACTOR[e.status], createdAt: new Date(e.at) })),
      paidAt,
      refunded,
      refundAt: d.status === "refunded" || d.status === "partially_refunded" ? new Date(Date.parse(events.at(-1)!.at)) : null,
    };
  });

  const orderRows = await db.insert(s.orders).values(built.map((b) => b.order)).returning({ id: s.orders.id, createdAt: s.orders.createdAt });
  orderRows.forEach((r, i) => {
    if (r.createdAt.getTime() !== built[i].order.createdAt.getTime()) throw new Error("RETURNING order mismatch"); // guards the id mapping below
  });
  await db.insert(s.orderItems).values(built.flatMap((b, i) => b.items.map((it) => ({ ...it, orderId: orderRows[i].id }))));
  await db.insert(s.orderEvents).values(built.flatMap((b, i) => b.events.map((e) => ({ ...e, orderId: orderRows[i].id }))));

  // One settled QPay invoice per paid order; an expired one for each unpaid cancellation. Pending orders have none.
  const paymentValues = built.flatMap((b, i): (typeof s.payments.$inferInsert)[] => {
    const id = orderRows[i].id;
    const created = b.order.createdAt;
    const base = { orderId: id, idempotencyKey: `order-${id}-1`, amountMnt: b.order.totalMnt, expiresAt: new Date(created.getTime() + DAY), createdAt: created };
    if (b.paidAt) return [{ ...base, invoiceId: `SEED-${id}`, status: "paid" as const, paidAt: b.paidAt, lastCheckedAt: b.paidAt, updatedAt: b.paidAt }];
    if (b.order.status === "cancelled") return [{ ...base, invoiceId: `SEED-${id}`, status: "expired" as const, lastCheckedAt: base.expiresAt, updatedAt: base.expiresAt }];
    return [];
  });
  if (paymentValues.length) await db.insert(s.payments).values(paymentValues);

  const refundValues = built.flatMap((b, i) =>
    b.refundAt && b.refunded > 0
      ? [{ orderId: orderRows[i].id, amountMnt: b.refunded, reason: "Захиалагчийн хүсэлтээр", bankReference: `SEED-REF-${orderRows[i].id}`, createdBy: "Seed", createdAt: b.refundAt }]
      : [],
  );
  if (refundValues.length) await db.insert(s.refunds).values(refundValues);

  console.log(
    `Seeded ${catRows.length} categories, ${productRows.length} products, ${variantRows.length} variants, ${reviewValues.length} reviews, ` +
      `${orderRows.length} orders, ${paymentValues.length} payments, ${refundValues.length} refunds` +
      (owner ? ` (${myOrders.length} for the first admin)` : "") +
      ` · now=${new Date(NOW).toISOString()}`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
