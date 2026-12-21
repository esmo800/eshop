import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import * as s from "@/db/schema";
import { getUser } from "@/lib/auth/server";
import { verifyMode } from "@/lib/verifymn/client";
import { MOCK_CALLBACK_SECRET, mockExpire, mockPay } from "@/lib/verifymn/mock";
import { SIGNATURE_HEADER, signCallback } from "@/lib/verifymn/signature";

// Development only (VERIFY_MN_MODE=mock): stands in for the shopper paying in their bank app. Marks the mock invoice
// PAID and, like Verify.MN, sends a signed GET to our own callback. A 404 in live mode, so it can't exist in production.
//   { orderId }                    pay, then callback
//   { orderId, callback: false }   pay silently: only polling/cron will notice
//   { orderId, amount }            pay a different amount (amount_mismatch)
//   { orderId, expire: true }      let the invoice expire

const Body = z.object({
  orderId: z.number().int().positive(),
  amount: z.number().int().positive().optional(),
  callback: z.boolean().default(true),
  expire: z.boolean().default(false),
});

export async function POST(request: Request) {
  if (verifyMode() !== "mock") return new Response(null, { status: 404 });
  const user = await getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: "bad request" }, { status: 400 });

  const [p] = await db
    .select({ invoiceId: s.payments.invoiceId })
    .from(s.payments)
    .innerJoin(s.orders, eq(s.orders.id, s.payments.orderId))
    .where(and(eq(s.orders.id, body.data.orderId), eq(s.orders.userId, user.id)))
    .orderBy(desc(s.payments.id))
    .limit(1);
  if (!p?.invoiceId) return Response.json({ error: "no invoice" }, { status: 404 });

  if (body.data.expire) {
    mockExpire(p.invoiceId);
    return Response.json({ ok: true });
  }
  const inv = mockPay(p.invoiceId, body.data.amount);
  if (!inv) return Response.json({ error: "invoice is not open" }, { status: 409 });
  if (!body.data.callback) return Response.json({ ok: true });

  // Same shape as Verify.MN: our query first, then invoiceId/status/amount/paidAt appended; signed as sent.
  const query = new URLSearchParams({ order: String(body.data.orderId), invoiceId: inv.invoiceId, status: "PAID", amount: String(inv.amount), paidAt: inv.paidAt ?? "" });
  const pathAndQuery = `/api/verify/qpay/callback?${query}`;
  const t = Math.floor(Date.now() / 1000);
  const secret = process.env.VERIFY_MN_CALLBACK_SECRET || MOCK_CALLBACK_SECRET;
  const res = await fetch(new URL(pathAndQuery, request.url), {
    headers: { [SIGNATURE_HEADER]: `t=${t},s=${signCallback(secret, t, pathAndQuery)}` },
    cache: "no-store",
  });
  return Response.json({ ok: res.ok, callbackStatus: res.status });
}
