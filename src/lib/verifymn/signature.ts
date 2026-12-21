import { createHmac, timingSafeEqual } from "node:crypto";

// Verify.MN callback signature (docs/callback, OpenAPI 1.42.0):
//   header  x-verify-signature: t=<unix seconds>,s=<64 lowercase hex>
//   signed  "<t>.<path>?<query>" with path and query exactly as received (no percent-decoding; no "?" without a query)
//   s       HMAC-SHA256(secret, signed), hex
// Calls more than 300 s away from now are rejected. During a secret rotation both secrets are accepted.

export const SIGNATURE_HEADER = "x-verify-signature";
export const MAX_SKEW_SECONDS = 300;

export function signCallback(secret: string, t: number, pathAndQuery: string) {
  return createHmac("sha256", secret).update(`${t}.${pathAndQuery}`).digest("hex");
}

export function parseSignatureHeader(header: string | null): { t: number; s: string } | null {
  if (!header || header.length > 200) return null;
  const parts = Object.fromEntries(header.split(",").map((p) => p.trim().split("=", 2) as [string, string]));
  const t = Number(parts.t);
  if (!/^\d{1,12}$/.test(parts.t ?? "") || !Number.isSafeInteger(t)) return null;
  if (!/^[0-9a-f]{64}$/.test(parts.s ?? "")) return null;
  return { t, s: parts.s };
}

export type SignatureCheck = "ok" | "malformed" | "stale" | "mismatch";

export function verifyCallbackSignature(opts: {
  header: string | null;
  pathAndQuery: string;
  secrets: (string | undefined)[];
  nowSeconds?: number;
}): SignatureCheck {
  const parsed = parseSignatureHeader(opts.header);
  if (!parsed) return "malformed";
  const now = opts.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - parsed.t) > MAX_SKEW_SECONDS) return "stale";
  const given = Buffer.from(parsed.s, "hex");
  for (const secret of opts.secrets) {
    if (!secret) continue;
    const expected = Buffer.from(signCallback(secret, parsed.t, opts.pathAndQuery), "hex");
    if (expected.length === given.length && timingSafeEqual(expected, given)) return "ok";
  }
  return "mismatch";
}

/**
 * The path and query of a request exactly as sent, taken from the URL string rather than re-serialised through
 * `new URL()`, so percent-encoding is left untouched.
 */
export function rawPathAndQuery(url: string) {
  const start = url.indexOf("/", url.indexOf("//") + 2);
  const rest = start === -1 ? "/" : url.slice(start);
  const hash = rest.indexOf("#");
  return hash === -1 ? rest : rest.slice(0, hash);
}
