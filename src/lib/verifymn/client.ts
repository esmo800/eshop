import "server-only";
import { z } from "zod";
import type { BankLink } from "@/db/schema";
import { classifyVerifyError, type VerifyErrorKind } from "./errors";
import { mockCreateInvoice, mockGetInvoice } from "./mock";

// Verify.MN QPay client (OpenAPI 1.42.0, https://api.verify.mn). Every call returns a result instead of throwing,
// so callers branch on `kind`. Logs carry the endpoint, status and code only: never the key, body or QR.

const BASE_URL = "https://api.verify.mn";
const TIMEOUT_MS = 8_000;

export type Invoice = {
  invoiceId: string;
  status: "OPEN" | "PAID" | "EXPIRED";
  amount: number;
  description: string;
  qrText?: string;
  qrImage?: string | null; // base64 PNG
  urls?: BankLink[];
  expiresAt: string;
  paidAt?: string | null;
};

export type VerifyResult<T> = { ok: true; data: T } | { ok: false; kind: VerifyErrorKind; status: number; code: string };

const InvoiceSchema = z.object({
  invoiceId: z.string().min(1),
  status: z.enum(["OPEN", "PAID", "EXPIRED"]),
  amount: z.number(),
  description: z.string().optional().default(""),
  qrText: z.string().optional(),
  qrImage: z.string().nullish(),
  urls: z.array(z.object({ name: z.string(), logo: z.string().optional().default(""), link: z.string() })).optional(),
  expiresAt: z.string(),
  paidAt: z.string().nullish(),
});

export function verifyMode(): "live" | "mock" {
  const mode = process.env.VERIFY_MN_MODE === "live" ? "live" : "mock";
  // env.ts already refuses to boot like this; checked again here because this is where money moves.
  if (mode === "mock" && process.env.VERCEL_ENV === "production") throw new Error("VERIFY_MN_MODE=mock is not allowed in production");
  return mode;
}

async function call<T>(method: "GET" | "POST", path: string, schema: z.ZodType<T>, opts: { body?: unknown; idempotencyKey?: string } = {}): Promise<VerifyResult<T>> {
  const headers: Record<string, string> = { Authorization: `Bearer ${process.env.VERIFY_MN_API_KEY ?? ""}`, Accept: "application/json" };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (err) {
    const code = err instanceof Error && err.name === "TimeoutError" ? "TIMEOUT" : "NETWORK";
    console.warn(`[verify] ${method} ${path.split("/").slice(0, 3).join("/")} → ${code}`);
    return { ok: false, kind: "transient", status: 0, code };
  }

  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const code = typeof (json as { code?: unknown })?.code === "string" ? (json as { code: string }).code : `HTTP_${res.status}`;
    console.warn(`[verify] ${method} ${path.split("/").slice(0, 3).join("/")} → ${res.status} ${code}`);
    return { ok: false, kind: classifyVerifyError(res.status, code), status: res.status, code };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    console.error(`[verify] ${method} ${path.split("/").slice(0, 3).join("/")} → unexpected response shape`);
    return { ok: false, kind: "transient", status: res.status, code: "BAD_RESPONSE" };
  }
  return { ok: true, data: parsed.data };
}

export type CreateInvoiceBody = { amount: number; description: string; callbackUrl?: string };

/** POST /qpay/invoices. The same key + same body replays the original invoice; a different body is a 422. */
export async function createInvoice(body: CreateInvoiceBody, idempotencyKey: string): Promise<VerifyResult<Invoice>> {
  if (verifyMode() === "mock") return mockCreateInvoice(body, idempotencyKey);
  return call("POST", "/qpay/invoices", InvoiceSchema, { body, idempotencyKey });
}

/** GET /qpay/invoices/{invoiceId}: the only thing that can make an order paid (callbacks are just a nudge). */
export async function getInvoice(invoiceId: string): Promise<VerifyResult<Invoice>> {
  if (verifyMode() === "mock") return mockGetInvoice(invoiceId);
  return call("GET", `/qpay/invoices/${encodeURIComponent(invoiceId)}`, InvoiceSchema);
}
