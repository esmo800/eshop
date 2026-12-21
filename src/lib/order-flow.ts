// Order rules shared by the admin UI (what to offer) and the server (what to accept). Client-safe: no server imports.
// docs/IMPLEMENTATION_PLAN.md §4.2.

import type { OrderStatus } from "@/db/schema";

/**
 * Fulfilment steps an admin may take, one at a time and only forwards. Everything else is refused:
 * pending → paid only by a verified QPay payment; anything → refunded/partially_refunded only by recording a refund.
 */
export const ADMIN_NEXT: Partial<Record<OrderStatus, OrderStatus>> = {
  paid: "processing",
  processing: "shipped",
  shipped: "delivered",
};

export function canMoveTo(from: OrderStatus, to: OrderStatus) {
  return from === to || ADMIN_NEXT[from] === to;
}

/** Orders whose money came in and may be (further) refunded. A cancelled order qualifies only with a paid_needs_refund payment. */
export const REFUNDABLE: readonly OrderStatus[] = ["paid", "processing", "shipped", "delivered", "partially_refunded"];

/** Who delivers. Free text is not offered so reports stay groupable. */
export const CARRIERS = ["Өөрийн жолооч", "Монгол шуудан", "Хүргэлтийн компани"] as const;

export type ReceiptLineInput = { name: string; options?: string | null; qty: number; unitPriceMnt: number };

/**
 * eBarimt lines for a receipt of `amountMnt`: the order's lines plus delivery when they add up to it (a first receipt),
 * otherwise one line for the amount (a reissue after a partial refund). Deterministic, so a retry with the same
 * Idempotency-Key sends the same body.
 */
export function receiptLines(items: ReceiptLineInput[], shippingMnt: number, amountMnt: number, label: string) {
  const lines = items.map((i) => ({ name: (i.options ? `${i.name} (${i.options})` : i.name).slice(0, 100), qty: i.qty, unitPrice: i.unitPriceMnt }));
  if (shippingMnt > 0) lines.push({ name: "Хүргэлт", qty: 1, unitPrice: shippingMnt });
  const sum = lines.reduce((n, l) => n + l.qty * l.unitPrice, 0);
  return sum === amountMnt ? lines : [{ name: label, qty: 1, unitPrice: amountMnt }];
}

/** Minutes to wait before retrying an eBarimt call that may or may not have gone through (same key, ≤ 24 h). */
export const EBARIMT_RETRY_MINUTES = [5, 15, 60, 180, 360, 720];
export const EBARIMT_KEY_TTL_HOURS = 24;

/** QPay plan (2%): what reaches the bank account, and what Verify.MN credits back to the balance. */
export function qpaySplit(amountMnt: number, plan: { feePct: number; verifyRebatePct: number }) {
  const feeMnt = Math.round((amountMnt * plan.feePct) / 100);
  return { feeMnt, netMnt: amountMnt - feeMnt, rebateMnt: Math.round((amountMnt * plan.verifyRebatePct) / 100) };
}
