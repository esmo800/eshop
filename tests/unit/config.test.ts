import { describe, expect, it } from "vitest";
import { QPAY_MAX_MNT, QPAY_MIN_MNT, SHIPPING, vatIncluded } from "@/lib/config";
import { formatPrice } from "@/lib/utils";

describe("formatPrice", () => {
  it("formats whole tögrög with grouping and ₮", () => {
    expect(formatPrice(12000)).toBe("12,000₮");
    expect(formatPrice(3_490_000)).toBe("3,490,000₮");
    expect(formatPrice(0)).toBe("0₮");
  });
});

describe("vatIncluded", () => {
  it("is 10/110 of a VAT-inclusive total, rounded to whole ₮", () => {
    expect(vatIncluded(110_000)).toBe(10_000);
    expect(vatIncluded(59_000)).toBe(5_364);
  });
});

describe("config", () => {
  it("matches Verify.MN QPay invoice limits", () => {
    expect(QPAY_MIN_MNT).toBe(100);
    expect(QPAY_MAX_MNT).toBe(100_000_000);
  });
  it("has the approved delivery prices", () => {
    expect([SHIPPING.ub_standard.mnt, SHIPPING.ub_express.mnt, SHIPPING.rural.mnt]).toEqual([5_000, 12_000, 15_000]);
  });
});
