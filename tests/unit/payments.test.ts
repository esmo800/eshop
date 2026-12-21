import { afterEach, describe, expect, it, vi } from "vitest";
import { CheckoutInput, methodsFor, priceOrder, shippingFor } from "@/lib/pricing";
import { classifyVerifyError } from "@/lib/verifymn/errors";
import { mockCreateInvoice, mockGetInvoice, mockPay } from "@/lib/verifymn/mock";
import { parseSignatureHeader, rawPathAndQuery, signCallback, verifyCallbackSignature } from "@/lib/verifymn/signature";

const SECRET = "test-secret";
const NOW = 1_800_000_000;
const PATH = "/api/verify/qpay/callback?order=7&invoiceId=inv_1&status=PAID&amount=144000&paidAt=2026-12-21T01%3A02%3A03Z";
const header = (secret: string, t = NOW, path = PATH) => `t=${t},s=${signCallback(secret, t, path)}`;

describe("callback signature", () => {
  it("accepts a correct signature", () => {
    expect(verifyCallbackSignature({ header: header(SECRET), pathAndQuery: PATH, secrets: [SECRET], nowSeconds: NOW })).toBe("ok");
  });

  it("accepts the previous secret during rotation", () => {
    expect(verifyCallbackSignature({ header: header("old"), pathAndQuery: PATH, secrets: ["new", "old"], nowSeconds: NOW })).toBe("ok");
  });

  it("rejects a wrong secret, a changed query, or a missing secret", () => {
    expect(verifyCallbackSignature({ header: header("other"), pathAndQuery: PATH, secrets: [SECRET], nowSeconds: NOW })).toBe("mismatch");
    const tampered = PATH.replace("amount=144000", "amount=100");
    expect(verifyCallbackSignature({ header: header(SECRET), pathAndQuery: tampered, secrets: [SECRET], nowSeconds: NOW })).toBe("mismatch");
    expect(verifyCallbackSignature({ header: header(SECRET), pathAndQuery: PATH, secrets: [undefined, ""], nowSeconds: NOW })).toBe("mismatch");
  });

  it("rejects timestamps more than 300 s away", () => {
    expect(verifyCallbackSignature({ header: header(SECRET, NOW - 301), pathAndQuery: PATH, secrets: [SECRET], nowSeconds: NOW })).toBe("stale");
    expect(verifyCallbackSignature({ header: header(SECRET, NOW + 301), pathAndQuery: PATH, secrets: [SECRET], nowSeconds: NOW })).toBe("stale");
    expect(verifyCallbackSignature({ header: header(SECRET, NOW - 300, PATH), pathAndQuery: PATH, secrets: [SECRET], nowSeconds: NOW })).toBe("ok");
  });

  it("rejects malformed headers", () => {
    for (const h of [null, "", "t=abc,s=00", `t=${NOW}`, `t=${NOW},s=${"g".repeat(64)}`, `t=${NOW},s=${"A".repeat(64)}`, "x".repeat(300)])
      expect(verifyCallbackSignature({ header: h, pathAndQuery: PATH, secrets: [SECRET], nowSeconds: NOW })).toBe("malformed");
    expect(parseSignatureHeader(` t=${NOW} , s=${"a".repeat(64)} `)).toEqual({ t: NOW, s: "a".repeat(64) });
  });

  it("keeps the path and query exactly as sent", () => {
    expect(rawPathAndQuery("https://shop.example/api/x?a=%3A&b=1+2#frag")).toBe("/api/x?a=%3A&b=1+2");
    expect(rawPathAndQuery("https://shop.example/api/x")).toBe("/api/x");
    expect(rawPathAndQuery("https://shop.example")).toBe("/");
  });
});

describe("classifyVerifyError", () => {
  it("sorts codes into transient, config and client", () => {
    expect(classifyVerifyError(503, "UNAVAILABLE")).toBe("transient");
    expect(classifyVerifyError(424, "RESULT_UNKNOWN")).toBe("transient");
    expect(classifyVerifyError(409, "IDEMPOTENCY_IN_PROGRESS")).toBe("transient");
    expect(classifyVerifyError(0, "TIMEOUT")).toBe("transient");
    expect(classifyVerifyError(402, "INSUFFICIENT_BALANCE")).toBe("config");
    expect(classifyVerifyError(409, "SETTINGS_INCOMPLETE")).toBe("config");
    expect(classifyVerifyError(403, "BRAND_PENDING")).toBe("config");
    expect(classifyVerifyError(422, "IDEMPOTENCY_CONFLICT")).toBe("client");
    expect(classifyVerifyError(400, "VALIDATION_FAILED")).toBe("client");
  });

  it("falls back on the HTTP status for unknown codes", () => {
    expect(classifyVerifyError(502, "SOMETHING_NEW")).toBe("transient");
    expect(classifyVerifyError(429, undefined)).toBe("transient");
    expect(classifyVerifyError(401, undefined)).toBe("config");
    expect(classifyVerifyError(404, "SOMETHING_NEW")).toBe("client");
  });
});

describe("pricing", () => {
  it("offers UB methods in Ulaanbaatar and rural elsewhere", () => {
    expect(methodsFor("Улаанбаатар")).toEqual(["ub_standard", "ub_express"]);
    expect(methodsFor("Дархан-Уул")).toEqual(["rural"]);
  });

  it("makes only UB standard free from 200,000₮", () => {
    expect(shippingFor("ub_standard", 199_999)).toBe(5_000);
    expect(shippingFor("ub_standard", 200_000)).toBe(0);
    expect(shippingFor("ub_express", 500_000)).toBe(12_000);
    expect(shippingFor("rural", 500_000)).toBe(15_000);
  });

  it("totals with VAT included (10/110)", () => {
    const p = priceOrder([{ priceMnt: 139_000, qty: 1 }], "ub_standard");
    expect(p).toMatchObject({ subtotalMnt: 139_000, shippingMnt: 5_000, totalMnt: 144_000, taxMnt: 13_091, payable: true });
    expect(priceOrder([{ priceMnt: 60_000_000, qty: 2 }], "rural").payable).toBe(false);
  });
});

describe("CheckoutInput", () => {
  const base = {
    name: "Бат",
    phone: "99112233",
    region: "Улаанбаатар",
    district: "Сүхбаатар",
    khoroo: "1-р хороо",
    line1: "Энхтайвны өргөн чөлөө 1",
    shippingMethod: "ub_standard",
    ebarimtType: "citizen",
  };
  const issues = (v: object) => (CheckoutInput.safeParse(v).error?.issues ?? []).map((i) => String(i.path[0]));

  it("accepts a complete UB address", () => expect(issues(base)).toEqual([]));
  it("needs an 8-digit phone", () => expect(issues({ ...base, phone: "9911223" })).toEqual(["phone"]));
  it("needs a UB district from the list", () => expect(issues({ ...base, district: "Дархан" })).toEqual(["district"]));
  it("rejects UB methods outside UB", () => expect(issues({ ...base, region: "Дархан-Уул", district: "Дархан" })).toEqual(["shippingMethod"]));
  it("needs a 7-digit register for business receipts", () => {
    expect(issues({ ...base, ebarimtType: "business" })).toEqual(["ebarimtRegNo"]);
    expect(issues({ ...base, ebarimtType: "business", ebarimtRegNo: "1234567" })).toEqual([]);
  });
  it("allows an empty consumer number but not a wrong one", () => {
    expect(issues({ ...base, ebarimtConsumerNo: "" })).toEqual([]);
    expect(issues({ ...base, ebarimtConsumerNo: "123" })).toEqual(["ebarimtConsumerNo"]);
  });
});

describe("mock Verify.MN", () => {
  afterEach(() => vi.useRealTimers());
  const body = { amount: 144_000, description: "ORD-1" };

  it("replays the same key and rejects a different body with 422", () => {
    const a = mockCreateInvoice(body, "order-1-1-test");
    const b = mockCreateInvoice(body, "order-1-1-test");
    expect(a.ok && b.ok && a.data.invoiceId === b.data.invoiceId).toBe(true);
    const c = mockCreateInvoice({ ...body, amount: 100 }, "order-1-1-test");
    expect(c).toMatchObject({ ok: false, status: 422, code: "IDEMPOTENCY_CONFLICT" });
  });

  it("pays once and reports PAID; GET carries no QR", () => {
    const r = mockCreateInvoice(body, "order-2-1-test");
    if (!r.ok) throw new Error("create failed");
    expect(mockPay(r.data.invoiceId)?.status).toBe("PAID");
    expect(mockPay(r.data.invoiceId)).toBeNull();
    const got = mockGetInvoice(r.data.invoiceId);
    expect(got.ok && got.data.status).toBe("PAID");
    expect(got.ok && got.data.qrText).toBeUndefined();
  });

  it("expires after 24 h", () => {
    const r = mockCreateInvoice(body, "order-3-1-test");
    if (!r.ok) throw new Error("create failed");
    vi.useFakeTimers({ now: Date.now() + 24 * 3_600_000 + 1_000 });
    const got = mockGetInvoice(r.data.invoiceId);
    expect(got.ok && got.data.status).toBe("EXPIRED");
  });
});
