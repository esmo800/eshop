import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { getUser } from "@/lib/auth/server";
import { releaseExpiredHolds, settleInvoice } from "@/server/payments";

// Polled by the pay page every 3 s. The shopper's own orders only (anyone else's is a 404, not a 403).
// Re-asks Verify.MN at most every 3 s per invoice; otherwise answers from the database.

export async function GET(_request: Request, ctx: RouteContext<"/api/payments/[orderId]/status">) {
  const user = await getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const orderId = Number((await ctx.params).orderId);
  if (!Number.isSafeInteger(orderId)) return Response.json({ error: "not found" }, { status: 404 });

  const minute = new Date().toISOString().slice(0, 16);
  const [usage] = await db
    .insert(s.aiUsage)
    .values({ visitorId: `user:${user.id}`, feature: `status@${minute}`, count: 1 })
    .onConflictDoUpdate({ target: [s.aiUsage.visitorId, s.aiUsage.feature, s.aiUsage.day], set: { count: sql`${s.aiUsage.count} + 1` } })
    .returning({ count: s.aiUsage.count });
  if (usage.count > 30) return Response.json({ error: "rate limited" }, { status: 429 });

  const read = () =>
    db
      .select({ status: s.orders.status, holdExpiresAt: s.orders.holdExpiresAt, payment: s.payments.status, invoiceId: s.payments.invoiceId, lastCheckedAt: s.payments.lastCheckedAt })
      .from(s.orders)
      .leftJoin(s.payments, eq(s.payments.orderId, s.orders.id))
      .where(and(eq(s.orders.id, orderId), eq(s.orders.userId, user.id)))
      .orderBy(desc(s.payments.id))
      .limit(1);

  let [row] = await read();
  if (!row) return Response.json({ error: "not found" }, { status: 404 });
  if (row.payment === "open" && row.invoiceId && (!row.lastCheckedAt || Date.now() - row.lastCheckedAt.getTime() > 3_000)) {
    await settleInvoice(row.invoiceId, "poll");
    [row] = await read();
  }
  if (row.status === "pending" && row.holdExpiresAt && row.holdExpiresAt < new Date()) {
    await releaseExpiredHolds(user.id);
    [row] = await read();
  }
  return Response.json(
    { status: row.status, payment: row.payment, holdExpiresAt: row.holdExpiresAt?.toISOString() ?? null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
