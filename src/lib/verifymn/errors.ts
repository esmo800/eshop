// How to react to a Verify.MN error, from its `code` (never the Mongolian `message`). Source: docs/errors, 1.42.0.
//   transient → retry later with the same Idempotency-Key
//   config    → our account/settings need a human (top up, brand, bank account, key): alert the admin
//   client    → this request is wrong or conflicts; retrying it as-is won't help

export type VerifyErrorKind = "transient" | "config" | "client";

const TRANSIENT = new Set([
  "IDEMPOTENCY_IN_PROGRESS",
  "THIRD_PARTY",
  "RESULT_UNKNOWN",
  "RATE_LIMITED",
  "INTERNAL_ERROR",
  "UNAVAILABLE",
  "QUEUE_UNAVAILABLE",
  // ours: no response at all
  "TIMEOUT",
  "NETWORK",
]);

const CONFIG = new Set([
  "UNAUTHORIZED",
  "INSUFFICIENT_BALANCE",
  "SCOPE_NOT_ALLOWED",
  "RESTRICTED",
  "IP_NOT_ALLOWED",
  "SERVICE_DISABLED",
  "BRAND_PENDING",
  "BRAND_NOT_SET",
  "SETTINGS_INCOMPLETE",
  "SHORTCODE_NOT_LIVE",
  "ACCOUNT_FROZEN",
]);

export function classifyVerifyError(status: number, code: string | undefined): VerifyErrorKind {
  if (code && TRANSIENT.has(code)) return "transient";
  if (code && CONFIG.has(code)) return "config";
  // The code on a 429 depends on which limit was hit, so fall back to the HTTP status.
  if (status === 429 || status >= 500 || status === 0) return "transient";
  if (status === 401 || status === 402 || status === 403 || status === 423) return "config";
  return "client";
}

/** Short Mongolian explanations for the admin alert; the raw code is always shown next to it. */
export const CONFIG_HINTS: Record<string, string> = {
  UNAUTHORIZED: "API түлхүүр буруу эсвэл хүчингүй (VERIFY_MN_API_KEY).",
  INSUFFICIENT_BALANCE: "Verify.MN-ийн үлдэгдэл хүрэлцэхгүй. Console-оос цэнэглэнэ үү.",
  SCOPE_NOT_ALLOWED: "API түлхүүрт QPay/eBarimt эрх олгоогүй.",
  IP_NOT_ALLOWED: "Серверийн IP Verify.MN-ийн зөвшөөрсөн жагсаалтад алга. Vercel-ийн IP солигддог тул IP шүүлтийг унтраана уу.",
  SERVICE_DISABLED: "QPay үйлчилгээ идэвхгүй байна.",
  RESTRICTED: "Бүртгэл хязгаарлагдсан. Verify.MN-тэй холбогдоно уу.",
  BRAND_PENDING: "Брэнд баталгаажаагүй байна.",
  BRAND_NOT_SET: "Брэнд тохируулаагүй байна.",
  SETTINGS_INCOMPLETE: "Мөнгө хүлээн авах дансаа Console-д тохируулна уу.",
  ACCOUNT_FROZEN: "Бүртгэл түр царцаагдсан. Verify.MN-тэй холбогдоно уу.",
};
