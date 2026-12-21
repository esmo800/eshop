import "server-only";
import { and, asc, count, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { orderNumber } from "@/lib/catalog";
import { EBARIMT_KEY_TTL_HOURS, EBARIMT_RETRY_MINUTES, REFUNDABLE, receiptLines } from "@/lib/order-flow";
import { formatPrice } from "@/lib/utils";
import { createReceipt, returnReceipt as deleteReceipt, type CreateReceiptBody } from "@/lib/verifymn/client";
import { CONFIG_HINTS } from "@/lib/verifymn/errors";
import { raiseAlert } from "./alerts";

// eBarimt (VAT receipts) through Verify.MN: docs/IMPLEMENTATION_PLAN.md §5.6, verify.mn/docs/ebarimt-receipt.
//   - Off unless EBARIMT_ENABLED=true: then nothing here calls Verify.MN (each call costs 20₮).
//   - One live receipt per order. Key ebarimt-<orderId>-<n>; a call whose result is unknown is retried with the same
//     key and body for up to 24 h (a new key could issue a second receipt). After that a human decides.
//   - lottery/qrData come back once: stored straight away.
//   - Refunds return the whole receipt (DELETE); a partial refund then reissues for what's left (§5.5).

export const ebarimtEnabled = () => process.env.EBARIMT_ENABLED === "true";

type Row = typeof s.ebarimtReceipts.$inferSelect;
export type IssueResult = { ok: true; status: "issued" | "pending" } | { ok: false; error: string };

/**
 * Starts a receipt for what the shopper has paid net of refunds, and makes the first attempt.
 * `kind: "issue"` after payment (automatic, or the admin's button for orders paid before eBarimt was on);
 * `"reissue"` after a partial refund returned the previous one.
 */
export async function issueReceipt(orderId: number, kind: "issue" | "reissue" = "issue"): Promise<IssueResult> {
  if (!ebarimtEnabled()) return { ok: false, error: "eBarimt идэвхгүй байна (EBARIMT_ENABLED)." };
  const row = await db.transaction(async (tx) => {
    const [o] = await tx
      .select({ status: s.orders.status, totalMnt: s.orders.totalMnt, refundedMnt: s.orders.refundedMnt })
      .from(s.orders)
      .where(eq(s.orders.id, orderId))
      .for("update");
    if (!o || !REFUNDABLE.includes(o.status)) return "Төлөгдсөн захиалгад л баримт олгоно.";
    const amountMnt = o.totalMnt - o.refundedMnt;
    if (amountMnt <= 0) return "Баримт олгох дүн үлдээгүй.";
    const [live] = await tx
      .select({ id: s.ebarimtReceipts.id })
      .from(s.ebarimtReceipts)
      .where(and(eq(s.ebarimtReceipts.orderId, orderId), inArray(s.ebarimtReceipts.status, ["pending", "issued"])));
    if (live) return "Энэ захиалгад баримт аль хэдийн олгосон эсвэл олгож байна.";
    const [{ n }] = await tx.select({ n: count() }).from(s.ebarimtReceipts).where(eq(s.ebarimtReceipts.orderId, orderId));
    const [r] = await tx
      .insert(s.ebarimtReceipts)
      .values({ orderId, kind, idempotencyKey: `ebarimt-${orderId}-${n + 1}`, amountMnt })
      .returning();
    return r;
  });
  if (typeof row === "string") return { ok: false, error: row };
  return attempt(row);
}

/** Cron: receipts waiting for a retry whose time has come. */
export async function retryDueReceipts(limit = 20) {
  if (!ebarimtEnabled()) return 0;
  const due = await db
    .select()
    .from(s.ebarimtReceipts)
    .where(and(eq(s.ebarimtReceipts.status, "pending"), or(isNull(s.ebarimtReceipts.nextRetryAt), lte(s.ebarimtReceipts.nextRetryAt, sql`now()`))))
    .orderBy(asc(s.ebarimtReceipts.id))
    .limit(limit);
  for (const r of due) await attempt(r);
  return due.length;
}

async function bodyFor(r: Row): Promise<CreateReceiptBody> {
  const [o] = await db.select().from(s.orders).where(eq(s.orders.id, r.orderId));
  const items = await db.select().from(s.orderItems).where(eq(s.orderItems.orderId, r.orderId)).orderBy(asc(s.orderItems.id));
  const business = o.ebarimtType === "business" && o.ebarimtRegNo;
  return {
    amount: r.amountMnt,
    items: receiptLines(items, o.shippingMnt, r.amountMnt, `Maison захиалга ${orderNumber(o.id)}`),
    ...(business ? { customerRegNo: o.ebarimtRegNo! } : o.ebarimtConsumerNo ? { consumerNo: o.ebarimtConsumerNo } : {}),
    paymentCode: "BANK_TRANSFER_QPAY",
  };
}

async function attempt(r: Row): Promise<IssueResult> {
  // Claim it for two minutes so the cron and the admin's button don't call at the same time.
  const [claimed] = await db
    .update(s.ebarimtReceipts)
    .set({ nextRetryAt: sql`now() + interval '2 minutes'`, attempts: sql`${s.ebarimtReceipts.attempts} + 1` })
    .where(
      and(
        eq(s.ebarimtReceipts.id, r.id),
        eq(s.ebarimtReceipts.status, "pending"),
        or(isNull(s.ebarimtReceipts.nextRetryAt), lte(s.ebarimtReceipts.nextRetryAt, sql`now()`)),
      ),
    )
    .returning({ attempts: s.ebarimtReceipts.attempts });
  if (!claimed) return { ok: true, status: "pending" };

  const res = await createReceipt(await bodyFor(r), r.idempotencyKey);
  const label = orderNumber(r.orderId);
  if (res.ok) {
    const d = res.data;
    // A replay (the first response was lost) carries no lottery/QR: the receipt exists but the shopper can't see it.
    const lost = !d.qrData;
    await db
      .update(s.ebarimtReceipts)
      .set({
        status: "issued",
        ddtd: d.ddtd,
        vatMnt: d.vat == null ? null : Math.round(d.vat),
        lottery: d.lottery ?? null,
        qrData: d.qrData ?? null,
        issuedAt: new Date(),
        nextRetryAt: null,
        error: lost ? "Сугалаа/QR ирээгүй (давтан хариу). Шаардлагатай бол цуцлаад дахин олгоно уу." : null,
      })
      .where(eq(s.ebarimtReceipts.id, r.id));
    return { ok: true, status: "issued" };
  }

  const expired = Date.now() - r.createdAt.getTime() > (EBARIMT_KEY_TTL_HOURS - 1) * 3_600_000;
  if (res.kind === "client" || expired) {
    await db.update(s.ebarimtReceipts).set({ status: "failed", nextRetryAt: null, error: res.code }).where(eq(s.ebarimtReceipts.id, r.id));
    await raiseAlert(
      "EBARIMT_FAILED",
      `${label}: eBarimt олгож чадсангүй (${res.code}${expired ? ", 24 цаг өнгөрсөн" : ""}). Үр дүн тодорхойгүй байж болзошгүй тул ebarimt.mn-ээс шалгаад гараар шийднэ үү.`,
      r.orderId,
    );
    return { ok: false, error: `eBarimt олгож чадсангүй: ${res.code}` };
  }

  // transient (maybe issued, maybe not) or config (balance, settings): same key later.
  const wait = EBARIMT_RETRY_MINUTES[Math.min(claimed.attempts - 1, EBARIMT_RETRY_MINUTES.length - 1)];
  await db
    .update(s.ebarimtReceipts)
    .set({ nextRetryAt: sql`now() + make_interval(mins => ${wait})`, error: res.code })
    .where(eq(s.ebarimtReceipts.id, r.id));
  if (res.kind === "config")
    await raiseAlert("EBARIMT_" + res.code, `${label}: eBarimt олгоход ${res.code}. ${CONFIG_HINTS[res.code] ?? ""} ${wait} минутын дараа дахин оролдоно.`.trim(), r.orderId);
  return { ok: true, status: "pending" };
}

/** DELETE every issued receipt of the order (full or partial refund). Returns an error message, or null. */
export async function returnReceipts(orderId: number): Promise<string | null> {
  if (!ebarimtEnabled()) return null;
  const issued = await db
    .select()
    .from(s.ebarimtReceipts)
    .where(and(eq(s.ebarimtReceipts.orderId, orderId), eq(s.ebarimtReceipts.status, "issued")));
  for (const r of issued) {
    const res = await deleteReceipt(r.ddtd!);
    if (res.ok || res.code === "ALREADY_RETURNED") {
      await db.update(s.ebarimtReceipts).set({ status: "returned", returnedAt: new Date() }).where(eq(s.ebarimtReceipts.id, r.id));
      continue;
    }
    await db.update(s.ebarimtReceipts).set({ error: `return: ${res.code}` }).where(eq(s.ebarimtReceipts.id, r.id));
    await raiseAlert("EBARIMT_RETURN_FAILED", `${orderNumber(orderId)}: eBarimt ${r.ddtd} цуцалж чадсангүй (${res.code}). Захиалгын хуудаснаас дахин оролдоно уу.`, orderId);
    return `eBarimt цуцалж чадсангүй: ${res.code}`;
  }
  return null;
}

/** After a refund: return the receipt, and if money is still kept, reissue for the rest (§5.5). */
export async function adjustAfterRefund(orderId: number) {
  if (!ebarimtEnabled()) return;
  const [pending] = await db
    .select({ id: s.ebarimtReceipts.id })
    .from(s.ebarimtReceipts)
    .where(and(eq(s.ebarimtReceipts.orderId, orderId), eq(s.ebarimtReceipts.status, "pending")));
  if (pending) {
    // Its result may still turn out issued for the old amount: leave it to a human rather than guess.
    await raiseAlert("EBARIMT_REFUND_PENDING", `${orderNumber(orderId)}: буцаалт хийх үед eBarimt олгогдож дуусаагүй байсан. Баримтыг шалгаад гараар засна уу.`, orderId);
    return;
  }
  const [hadReceipt] = await db.select({ id: s.ebarimtReceipts.id }).from(s.ebarimtReceipts).where(eq(s.ebarimtReceipts.orderId, orderId)).limit(1);
  if (!hadReceipt) return; // never issued (paid before eBarimt was on): nothing to correct
  if (await returnReceipts(orderId)) return;
  const [o] = await db.select({ status: s.orders.status, totalMnt: s.orders.totalMnt, refundedMnt: s.orders.refundedMnt }).from(s.orders).where(eq(s.orders.id, orderId));
  if (o && o.status === "partially_refunded" && o.totalMnt > o.refundedMnt) {
    const r = await issueReceipt(orderId, "reissue");
    if (!r.ok) await raiseAlert("EBARIMT_REISSUE_FAILED", `${orderNumber(orderId)}: үлдэгдэл ${formatPrice(o.totalMnt - o.refundedMnt)}-д баримт дахин олгож чадсангүй: ${r.error}`, orderId);
  }
}
