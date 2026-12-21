import "server-only";
import { randomUUID } from "node:crypto";
import type { BankLink } from "@/db/schema";
import type { CreateReceiptBody, Invoice, Receipt, VerifyResult } from "./client";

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

/* ---------- eBarimt ---------- */

type MockReceipt = Receipt & { key: string; body: string };
type ReceiptStore = { byDdtd: Map<string, MockReceipt>; byKey: Map<string, string>; failNext: string[] };
const g = globalThis as { __verifyMockReceipts?: ReceiptStore };
const receipts: ReceiptStore = (g.__verifyMockReceipts ??= { byDdtd: new Map(), byKey: new Map(), failNext: [] });

/** Tests: make the next create calls fail with these codes (e.g. RESULT_UNKNOWN), in order. */
export function mockEbarimtFailNext(...codes: string[]) {
  receipts.failNext.push(...codes);
}

const STATUS_OF: Record<string, number> = { RESULT_UNKNOWN: 424, THIRD_PARTY: 424, INSUFFICIENT_BALANCE: 402, SETTINGS_INCOMPLETE: 409, VALIDATION_FAILED: 400 };
const KIND_OF: Record<string, "transient" | "config" | "client"> = { RESULT_UNKNOWN: "transient", THIRD_PARTY: "transient", INSUFFICIENT_BALANCE: "config", SETTINGS_INCOMPLETE: "config", VALIDATION_FAILED: "client" };

export function mockCreateReceipt(body: CreateReceiptBody, key: string): VerifyResult<Receipt> {
  const fail = receipts.failNext.shift();
  if (fail) return { ok: false, kind: KIND_OF[fail] ?? "client", status: STATUS_OF[fail] ?? 400, code: fail };
  const json = JSON.stringify(body);
  const existing = receipts.byKey.get(key);
  if (existing) {
    const r = receipts.byDdtd.get(existing)!;
    if (r.body !== json) return { ok: false, kind: "client", status: 422, code: "IDEMPOTENCY_CONFLICT" };
    return { ok: true, data: { ddtd: r.ddtd, status: r.status, amount: r.amount, vat: r.vat, date: r.date, lottery: null, qrData: null } }; // replay
  }
  const lines = body.items.reduce((n, l) => n + l.qty * l.unitPrice, 0);
  if (Math.abs(lines - body.amount) > 0.001) return { ok: false, kind: "client", status: 400, code: "VALIDATION_FAILED" };
  const ddtd = Array.from({ length: 33 }, () => Math.floor(Math.random() * 10)).join("");
  const r: MockReceipt = {
    ddtd,
    status: "ISSUED",
    amount: body.amount,
    vat: Math.round((body.amount * 10) / 110 * 100) / 100,
    lottery: body.customerRegNo ? null : `MK ${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
    qrData: `MOCK-EBARIMT-${randomUUID()}`,
    date: new Date().toISOString().replace("T", " ").slice(0, 19),
    key,
    body: json,
  };
  receipts.byDdtd.set(ddtd, r);
  receipts.byKey.set(key, ddtd);
  return { ok: true, data: { ddtd, status: r.status, amount: r.amount, vat: r.vat, lottery: r.lottery, qrData: r.qrData, date: r.date } };
}

export function mockReturnReceipt(ddtd: string): VerifyResult<{ ddtd: string; status: string }> {
  const r = receipts.byDdtd.get(ddtd);
  if (!r) return { ok: false, kind: "client", status: 404, code: "NOT_FOUND" };
  if (r.status === "RETURNED") return { ok: false, kind: "client", status: 409, code: "ALREADY_RETURNED" };
  r.status = "RETURNED";
  return { ok: true, data: { ddtd, status: "RETURNED" } };
}
