import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { revalidateTag } from "next/cache";
import { db } from "@/db";
import * as s from "@/db/schema";
import { loadOrder } from "./orders";

// Order state helpers that need no payment provider. Verify.MN (QPay) settlement — settleInvoice, callback, polling,
// reconcile cron — lands in phase 5 (docs/IMPLEMENTATION_PLAN.md §5). Every transition is a conditional UPDATE so
// concurrent callers each change state at most once.

/** pending → cancelled (hold expired, shopper cancelled, or the invoice never started): the held stock goes back. */
export async function releaseOrder(orderId: number, note: string, actor = "System") {
  const released = await db.transaction(async (tx) => {
    const [o] = await tx
      .update(s.orders)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(and(eq(s.orders.id, orderId), eq(s.orders.status, "pending")))
      .returning({ id: s.orders.id });
    if (!o) return false;
    await tx.execute(sql`update product_variants v set stock = v.stock + i.qty from order_items i where i.order_id = ${o.id} and i.variant_id = v.id`);
    await tx.insert(s.orderEvents).values({ orderId: o.id, status: "cancelled", note, actor });
    return true;
  });
  if (released) revalidateTag("products", "max");
  return released;
}

/** Success page: trusts nothing from the URL beyond the id — the order must be the shopper's and already paid. */
export async function confirmCheckout(orderId: number, userId: string) {
  const [o] = await db
    .select({ id: s.orders.id })
    .from(s.orders)
    .where(and(eq(s.orders.id, orderId), eq(s.orders.userId, userId)));
  return o ? loadOrder(o.id) : undefined;
}

/** Cancel page / "Цуцлах": releases the shopper's own pending order now instead of when the hold runs out. */
export async function cancelCheckout(orderId: number, userId: string) {
  const [o] = await db
    .select({ id: s.orders.id })
    .from(s.orders)
    .where(and(eq(s.orders.id, orderId), eq(s.orders.userId, userId), eq(s.orders.status, "pending")));
  if (o) await releaseOrder(o.id, "Захиалагч цуцалсан", "Customer");
}
