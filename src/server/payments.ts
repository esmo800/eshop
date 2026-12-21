import "server-only";
import { and, asc, eq, gt, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import { revalidateTag } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import * as s from "@/db/schema";
import { orderNumber } from "@/lib/catalog";
import { sendAdminEmail, sendLowStockAlert, sendOrderEmail } from "@/lib/email";
import { createInvoice, getInvoice, type Invoice } from "@/lib/verifymn/client";
import { CONFIG_HINTS } from "@/lib/verifymn/errors";
import { formatPrice } from "@/lib/utils";
import { releaseOrder } from "./checkout";
import { loadOrder } from "./orders";

// Verify.MN (QPay) payments: docs/IMPLEMENTATION_PLAN.md §4–5.
//   openInvoice   creating → open (or create_failed + released order)
//   settleInvoice the one place an order becomes paid; callback, polling and cron all call it. It trusts only
//                 GET /qpay/invoices/{id}, never the callback's query or the browser.
//   reconcile     the cron: re-checks open invoices, retries `creating`, releases expired holds, resends emails.
// Every state change is a conditional UPDATE (WHERE status = …), so concurrent callers change state at most once.

type Source = (typeof s.PAYMENT_EVENT_SOURCES)[number];
const RETRY_DELAYS_MS = [500, 1500, 4000];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function recordEvent(e: { invoiceId?: string | null; orderId?: number; source: Source; type: string; error?: string }) {
  await db.insert(s.paymentEvents).values({ invoiceId: e.invoiceId ?? null, orderId: e.orderId, source: e.source, type: e.type, error: e.error ?? null });
}

/** Dashboard alert, plus an email unless the same code was emailed in the last hour. */
export async function raiseAlert(code: string, message: string, orderId?: number) {
  const [recent] = await db
    .select({ id: s.adminAlerts.id })
    .from(s.adminAlerts)
    .where(and(eq(s.adminAlerts.code, code), isNotNull(s.adminAlerts.emailedAt), gt(s.adminAlerts.createdAt, sql`now() - interval '1 hour'`)))
    .limit(1);
  const [alert] = await db.insert(s.adminAlerts).values({ code, message, orderId }).returning({ id: s.adminAlerts.id });
  console.warn(`[alert] ${code}${orderId ? ` order=${orderId}` : ""}`);
  if (recent) return;
  const error = await sendAdminEmail(`Анхааруулга: ${code}`, `${message}\n\n${process.env.NEXT_PUBLIC_APP_URL}/admin`);
  if (!error) await db.update(s.adminAlerts).set({ emailedAt: new Date() }).where(eq(s.adminAlerts.id, alert.id));
}

function callbackUrl(orderId: number) {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "";
  // Verify.MN only calls https URLs; on http://localhost the pay page's polling does the job instead.
  return base.startsWith("https://") ? `${base}/api/verify/qpay/callback?order=${orderId}` : undefined;
}

export type OpenResult = "open" | "pending" | "failed";

/**
 * creating → open. Same key and same body on every try, so a retry after a timeout replays the invoice that may
 * already exist instead of making a second one. `interactive` (checkout) retries transient errors a few times;
 * the cron tries once per run.
 */
export async function openInvoice(paymentId: number, { interactive = false } = {}): Promise<OpenResult> {
  const [p] = await db.select().from(s.payments).where(eq(s.payments.id, paymentId));
  if (!p || p.status !== "creating") return p?.status === "open" ? "open" : "failed";
  const body = { amount: p.amountMnt, description: `Maison захиалга ${orderNumber(p.orderId)}`, callbackUrl: callbackUrl(p.orderId) };
  if (!body.callbackUrl) delete body.callbackUrl;

  let result = await createInvoice(body, p.idempotencyKey);
  for (const delay of interactive ? RETRY_DELAYS_MS : []) {
    if (result.ok || result.kind !== "transient") break;
    await sleep(delay);
    result = await createInvoice(body, p.idempotencyKey);
  }

  if (result.ok) {
    const inv = result.data;
    await db
      .update(s.payments)
      .set({
        status: "open",
        invoiceId: inv.invoiceId,
        qrText: inv.qrText ?? null,
        qrImage: inv.qrImage ?? null,
        urls: inv.urls ?? [],
        expiresAt: new Date(inv.expiresAt),
        error: null,
        updatedAt: new Date(),
      })
      .where(and(eq(s.payments.id, p.id), eq(s.payments.status, "creating")));
    await recordEvent({ invoiceId: inv.invoiceId, orderId: p.orderId, source: interactive ? "checkout" : "cron", type: "invoice_created" });
    return "open";
  }

  await recordEvent({ orderId: p.orderId, source: interactive ? "checkout" : "cron", type: "invoice_create_error", error: result.code });
  if (result.kind === "transient") {
    // Still `creating`: the cron keeps retrying with the same key until the hold runs out.
    await db.update(s.payments).set({ error: result.code, updatedAt: new Date() }).where(eq(s.payments.id, p.id));
    return "pending";
  }
  await db.update(s.payments).set({ status: "create_failed", error: result.code, updatedAt: new Date() }).where(and(eq(s.payments.id, p.id), eq(s.payments.status, "creating")));
  await releaseOrder(p.orderId, `QPay нэхэмжлэх үүсгэж чадсангүй (${result.code})`);
  if (result.kind === "config")
    await raiseAlert(result.code, `QPay нэхэмжлэх үүсгэх боломжгүй: ${result.code}. ${CONFIG_HINTS[result.code] ?? ""}`.trim(), p.orderId);
  return "failed";
}

export type SettleResult = "paid" | "late_paid" | "needs_refund" | "already" | "open" | "expired" | "mismatch" | "unknown" | "error";

class NeedsRefund extends Error {}

/**
 * Makes an order paid if, and only if, Verify.MN says its invoice is PAID for exactly the order's amount.
 * Safe to call any number of times from anywhere: callback, the pay page's polling, the cron.
 */
export async function settleInvoice(invoiceId: string, source: Source): Promise<SettleResult> {
  const [p] = await db.select().from(s.payments).where(eq(s.payments.invoiceId, invoiceId));
  if (!p) return "unknown";
  if (p.status === "paid" || p.status === "paid_needs_refund" || p.status === "amount_mismatch") return "already";

  const r = await getInvoice(invoiceId);
  await db.update(s.payments).set({ lastCheckedAt: new Date() }).where(eq(s.payments.id, p.id));
  if (!r.ok) {
    await recordEvent({ invoiceId, orderId: p.orderId, source, type: "status_check_error", error: r.code });
    return "error";
  }
  const inv = r.data;

  if (inv.status === "OPEN") return "open";
  if (inv.status === "EXPIRED") {
    const [changed] = await db
      .update(s.payments)
      .set({ status: "expired", updatedAt: new Date() })
      .where(and(eq(s.payments.id, p.id), eq(s.payments.status, "open")))
      .returning({ id: s.payments.id });
    if (changed) {
      await recordEvent({ invoiceId, orderId: p.orderId, source, type: "expired" });
      await releaseOrder(p.orderId, "QPay нэхэмжлэхийн хугацаа дууссан");
    }
    return "expired";
  }

  // PAID
  if (inv.amount !== p.amountMnt) {
    const [changed] = await db
      .update(s.payments)
      .set({ status: "amount_mismatch", paidAt: paidAt(inv), error: `amount ${inv.amount} ≠ ${p.amountMnt}`, updatedAt: new Date() })
      .where(and(eq(s.payments.id, p.id), inArray(s.payments.status, ["open", "expired", "creating"])))
      .returning({ id: s.payments.id });
    if (changed) {
      await recordEvent({ invoiceId, orderId: p.orderId, source, type: "amount_mismatch", error: `${inv.amount} ≠ ${p.amountMnt}` });
      await raiseAlert(
        "AMOUNT_MISMATCH",
        `${orderNumber(p.orderId)}: QPay-ээр ${formatPrice(inv.amount)} төлөгдсөн, захиалгын дүн ${formatPrice(p.amountMnt)}. Захиалга төлөгдсөнд тооцогдоогүй. Шалгаад гараар шийднэ үү.`,
        p.orderId,
      );
    }
    return changed ? "mismatch" : "already";
  }

  let result: SettleResult;
  try {
    result = await db.transaction(async (tx) => {
      const [order] = await tx.select({ id: s.orders.id, status: s.orders.status, userId: s.orders.userId }).from(s.orders).where(eq(s.orders.id, p.orderId)).for("update");
      const [pay] = await tx.select({ status: s.payments.status }).from(s.payments).where(eq(s.payments.id, p.id)).for("update");
      if (!order || !pay || !["open", "expired", "creating"].includes(pay.status)) return "already" as const;

      if (order.status === "pending") {
        await tx.update(s.orders).set({ status: "paid", paymentMethod: "QPay", holdExpiresAt: null, updatedAt: new Date() }).where(eq(s.orders.id, order.id));
      } else if (order.status === "cancelled") {
        // Paid after the hold ran out: take the stock again, all lines or none.
        const lines = await tx.select({ variantId: s.orderItems.variantId, qty: s.orderItems.qty }).from(s.orderItems).where(eq(s.orderItems.orderId, order.id));
        for (const l of lines) {
          if (!l.variantId) throw new NeedsRefund();
          const [held] = await tx.execute<{ id: number }>(
            sql`update product_variants set stock = stock - ${l.qty} where id = ${l.variantId} and stock >= ${l.qty} returning id`,
          ).then((res) => res.rows);
          if (!held) throw new NeedsRefund();
        }
        await tx.update(s.orders).set({ status: "paid", paymentMethod: "QPay", holdExpiresAt: null, updatedAt: new Date() }).where(eq(s.orders.id, order.id));
      } else {
        // The order is already paid (or further along) through another invoice: this money is extra.
        throw new NeedsRefund();
      }

      await tx.update(s.payments).set({ status: "paid", paidAt: paidAt(inv), error: null, updatedAt: new Date() }).where(eq(s.payments.id, p.id));
      await tx.insert(s.orderEvents).values({
        orderId: order.id,
        status: "paid",
        note: order.status === "cancelled" ? `QPay · хожуу төлбөр, нөөцийг дахин авсан` : "QPay",
        actor: "System",
      });
      // The bag is now an order: clear those variants from the shopper's cart.
      if (order.userId)
        await tx.execute(sql`delete from cart_items ci using carts c, order_items oi
          where ci.cart_id = c.id and c.user_id = ${order.userId} and oi.order_id = ${order.id} and ci.variant_id = oi.variant_id`);
      return order.status === "cancelled" ? ("late_paid" as const) : ("paid" as const);
    });
  } catch (err) {
    if (!(err instanceof NeedsRefund)) throw err;
    const [changed] = await db
      .update(s.payments)
      .set({ status: "paid_needs_refund", paidAt: paidAt(inv), updatedAt: new Date() })
      .where(and(eq(s.payments.id, p.id), inArray(s.payments.status, ["open", "expired", "creating"])))
      .returning({ id: s.payments.id });
    if (!changed) return "already";
    await recordEvent({ invoiceId, orderId: p.orderId, source, type: "paid_needs_refund" });
    await raiseAlert(
      "PAID_NEEDS_REFUND",
      `${orderNumber(p.orderId)}: QPay-ээр ${formatPrice(inv.amount)} төлөгдсөн боловч захиалгыг биелүүлэх боломжгүй (нөөц дууссан эсвэл давхар төлбөр). Хэрэглэгчид мөнгийг банкаар буцаана уу.`,
      p.orderId,
    );
    after(() => notifyNeedsRefund(p.orderId));
    return "needs_refund";
  }

  if (result === "paid" || result === "late_paid") {
    await recordEvent({ invoiceId, orderId: p.orderId, source, type: result });
    revalidateTag("products", "max");
    after(() => afterPaid(p.orderId));
  }
  return result;
}

const paidAt = (inv: Invoice) => (inv.paidAt ? new Date(inv.paidAt) : new Date());

/** Confirmation email (marked sent only when Resend accepts it; the cron retries) and the low-stock alert. */
export async function afterPaid(orderId: number) {
  await sendConfirmation(orderId);
  const low = await db
    .select({ name: s.orderItems.name, sku: s.productVariants.sku, stock: s.productVariants.stock })
    .from(s.orderItems)
    .innerJoin(s.productVariants, eq(s.productVariants.id, s.orderItems.variantId))
    .where(and(eq(s.orderItems.orderId, orderId), lte(s.productVariants.stock, s.productVariants.lowStockThreshold)));
  if (low.length) await sendLowStockAlert(low);
}

async function sendConfirmation(orderId: number) {
  const order = await loadOrder(orderId);
  if (!order) return;
  const [row] = await db.select({ sent: s.orders.confirmationSentAt }).from(s.orders).where(eq(s.orders.id, orderId));
  if (row?.sent) return;
  const error = await sendOrderEmail("confirmation", order);
  if (!error) await db.update(s.orders).set({ confirmationSentAt: new Date() }).where(and(eq(s.orders.id, orderId), isNull(s.orders.confirmationSentAt)));
}

async function notifyNeedsRefund(orderId: number) {
  const order = await loadOrder(orderId);
  if (order) await sendOrderEmail("payment_refund_pending", order);
}

/** pending orders whose 30-minute hold has run out go back to stock. Their invoice stays watched for 24 h. */
export async function releaseExpiredHolds(userId?: string, limit = 50) {
  const rows = await db
    .select({ id: s.orders.id })
    .from(s.orders)
    .where(and(eq(s.orders.status, "pending"), lt(s.orders.holdExpiresAt, new Date()), userId ? eq(s.orders.userId, userId) : undefined))
    .orderBy(asc(s.orders.holdExpiresAt))
    .limit(limit);
  for (const o of rows) await releaseOrder(o.id, "Төлбөрийн 30 минутын хугацаа дууссан");
  return rows.length;
}

/** Cron (every 2 minutes): bounded to ~50 invoices and ~50 seconds per run. */
export async function reconcile() {
  const started = Date.now();
  const budget = () => Date.now() - started < 50_000;
  const stats = { checked: 0, paid: 0, retried: 0, released: 0, emails: 0, guestCarts: 0 };

  // 1. Open invoices not checked in the last minute (callbacks can be lost).
  const open = await db
    .select({ invoiceId: s.payments.invoiceId })
    .from(s.payments)
    .where(
      and(
        eq(s.payments.status, "open"),
        isNotNull(s.payments.invoiceId),
        or(isNull(s.payments.lastCheckedAt), lt(s.payments.lastCheckedAt, sql`now() - interval '1 minute'`)),
      ),
    )
    .orderBy(sql`${s.payments.lastCheckedAt} asc nulls first`)
    .limit(50);
  for (const p of open) {
    if (!budget()) break;
    const r = await settleInvoice(p.invoiceId!, "cron");
    stats.checked++;
    if (r === "paid" || r === "late_paid") stats.paid++;
  }

  // 2. Invoices that never got created (timeouts): same key, so a replay returns the invoice if it exists.
  const creating = await db
    .select({ id: s.payments.id })
    .from(s.payments)
    .where(and(eq(s.payments.status, "creating"), gt(s.payments.createdAt, sql`now() - interval '24 hours'`)))
    .limit(20);
  for (const p of creating) {
    if (!budget()) break;
    await openInvoice(p.id);
    stats.retried++;
  }

  // 3. Holds that ran out.
  if (budget()) stats.released = await releaseExpiredHolds();

  // 4. Confirmation emails that didn't go out (Resend down, or not configured yet).
  const unsent = await db
    .select({ id: s.orders.id })
    .from(s.orders)
    .innerJoin(s.payments, and(eq(s.payments.orderId, s.orders.id), eq(s.payments.status, "paid")))
    .where(and(isNull(s.orders.confirmationSentAt), inArray(s.orders.status, ["paid", "processing"]), lt(s.orders.updatedAt, sql`now() - interval '2 minutes'`)))
    .limit(10);
  for (const o of unsent) {
    if (!budget()) break;
    await sendConfirmation(o.id);
    stats.emails++;
  }

  // 5. Guest bags nobody came back for (the cookie lasts 30 days).
  if (budget()) {
    const gone = await db.delete(s.carts).where(and(isNull(s.carts.userId), lt(s.carts.updatedAt, sql`now() - interval '30 days'`))).returning({ id: s.carts.id });
    stats.guestCarts = gone.length;
  }
  return stats;
}
