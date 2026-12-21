import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { verifyMode } from "@/lib/verifymn/client";
import { MOCK_CALLBACK_SECRET } from "@/lib/verifymn/mock";
import { SIGNATURE_HEADER, rawPathAndQuery, verifyCallbackSignature } from "@/lib/verifymn/signature";
import { settleInvoice } from "@/server/payments";

// Verify.MN calls GET <callbackUrl>&invoiceId=…&status=PAID&amount=…&paidAt=… when an invoice is paid.
// The call is only a nudge: the signature proves it's Verify.MN, then settleInvoice() asks Verify.MN for the
// invoice itself. Nothing from the query (status, amount) is trusted. A non-2xx makes Verify.MN retry
// (1, 5, 30 min, 2 h), so "couldn't check yet" answers 503. Logs: invoice id, timestamp and result only.

const SETTLE_TIMEOUT_MS = 2_500; // Verify.MN waits 3 s for an answer

export async function GET(request: Request) {
  const pathAndQuery = rawPathAndQuery(request.url);
  const header = request.headers.get(SIGNATURE_HEADER);
  const secrets = [process.env.VERIFY_MN_CALLBACK_SECRET, process.env.VERIFY_MN_CALLBACK_SECRET_PREVIOUS];
  if (verifyMode() === "mock") secrets.push(MOCK_CALLBACK_SECRET);
  const check = verifyCallbackSignature({ header, pathAndQuery, secrets });
  const t = header?.match(/t=(\d+)/)?.[1] ?? "-";
  if (check !== "ok") {
    console.warn(`[callback] rejected t=${t} reason=${check}`);
    return Response.json({ error: "invalid signature" }, { status: 401 });
  }

  const params = new URL(request.url).searchParams;
  const invoiceId = params.get("invoiceId") ?? "";
  const orderId = Number(params.get("order"));
  if (!invoiceId || invoiceId.length > 200 || !Number.isSafeInteger(orderId)) return Response.json({ error: "bad request" }, { status: 400 });

  // The invoice must be the one we created for this order.
  const [p] = await db
    .select({ id: s.payments.id })
    .from(s.payments)
    .where(and(eq(s.payments.invoiceId, invoiceId), eq(s.payments.orderId, orderId)));
  if (!p) {
    console.warn(`[callback] unknown invoice=${invoiceId} t=${t}`);
    return Response.json({ error: "not found" }, { status: 404 });
  }

  const result = await Promise.race([
    settleInvoice(invoiceId, "callback").catch(() => "error" as const),
    new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), SETTLE_TIMEOUT_MS)),
  ]);
  console.info(`[callback] invoice=${invoiceId} t=${t} result=${result}`);
  // "open": Verify.MN says paid but its own GET doesn't yet; let it retry.
  const done = ["paid", "late_paid", "already", "needs_refund", "mismatch", "expired"].includes(result);
  return Response.json({ ok: done }, { status: done ? 200 : 503 });
}
