import "server-only";
import { randomUUID } from "node:crypto";
import type { BankLink } from "@/db/schema";
import type { Invoice, VerifyResult } from "./client";

// VERIFY_MN_MODE=mock: a stand-in for Verify.MN in development and tests. Never used in production (env.ts refuses
// mock there, and client.ts checks again). Invoices live in memory on globalThis, so they survive hot reloads but
// not a server restart; the same Idempotency-Key replays the same invoice, like the real API.

/** Used to sign mock callbacks when VERIFY_MN_CALLBACK_SECRET is empty. Only ever accepted in mock mode. */
export const MOCK_CALLBACK_SECRET = "mock-callback-secret-not-for-production";

type MockInvoice = Invoice & { key: string; body: string };
const store = ((globalThis as { __verifyMock?: { byId: Map<string, MockInvoice>; byKey: Map<string, string> } }).__verifyMock ??= {
  byId: new Map(),
  byKey: new Map(),
});

const BANKS: BankLink[] = ["Хаан банк", "Голомт банк", "Худалдаа хөгжлийн банк", "Хас банк"].map((name) => ({ name, logo: "", link: "#mock" }));

export function mockCreateInvoice(body: { amount: number; description: string; callbackUrl?: string }, key: string): VerifyResult<Invoice> {
  const serial = JSON.stringify(body);
  const existing = store.byKey.get(key);
  if (existing) {
    const inv = store.byId.get(existing)!;
    if (inv.body !== serial) return { ok: false, kind: "client", status: 422, code: "IDEMPOTENCY_CONFLICT" };
    return { ok: true, data: strip(inv) };
  }
  const invoiceId = `mock_${randomUUID()}`;
  const inv: MockInvoice = {
    invoiceId,
    status: "OPEN",
    amount: body.amount,
    description: body.description,
    qrText: `MOCK-QPAY:${invoiceId}:${body.amount}`,
    qrImage: null,
    urls: BANKS,
    expiresAt: new Date(Date.now() + 24 * 3600_000).toISOString(),
    paidAt: null,
    key,
    body: serial,
  };
  store.byId.set(invoiceId, inv);
  store.byKey.set(key, invoiceId);
  return { ok: true, data: strip(inv) };
}

export function mockGetInvoice(invoiceId: string): VerifyResult<Invoice> {
  const inv = store.byId.get(invoiceId);
  if (!inv) return { ok: false, kind: "client", status: 404, code: "NOT_FOUND" };
  if (inv.status === "OPEN" && Date.parse(inv.expiresAt) < Date.now()) inv.status = "EXPIRED";
  // GET doesn't return the QR, like the real API
  const rest: Invoice = { ...strip(inv), qrText: undefined, qrImage: undefined, urls: undefined };
  return { ok: true, data: rest };
}

/** "Pay" a mock invoice. `amount` lets tests simulate a payment that doesn't match the order. */
export function mockPay(invoiceId: string, amount?: number) {
  const inv = store.byId.get(invoiceId);
  if (!inv || inv.status !== "OPEN") return null;
  inv.status = "PAID";
  inv.paidAt = new Date().toISOString();
  if (amount !== undefined) inv.amount = amount;
  return strip(inv);
}

export function mockExpire(invoiceId: string) {
  const inv = store.byId.get(invoiceId);
  if (inv?.status === "OPEN") inv.status = "EXPIRED";
}

function strip(inv: MockInvoice): Invoice {
  const rest: Partial<MockInvoice> = { ...inv };
  delete rest.key;
  delete rest.body;
  return rest as Invoice;
}
