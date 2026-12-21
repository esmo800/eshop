// Store-wide business constants (approved 2026-12-18). Client-safe: no secrets. Money is integer ₮.
// Wired into cart/checkout in phases 1 and 5; change values here only.

export const CURRENCY = "mnt";

/** Verify.MN QPay invoice limits (OpenAPI 1.42.0). */
export const QPAY_MIN_MNT = 100;
export const QPAY_MAX_MNT = 100_000_000;
/** QPay 2% plan: 98% lands in the bank account, +0.6% returns to the Verify.MN balance. Used by the finance CSV. */
export const QPAY_PLAN = { feePct: 2, verifyRebatePct: 0.6 } as const;
/** Payee name the bank app shows for QPay payments via Verify.MN. */
export const QPAY_PAYEE_NAME = "БАТУ МАЙНД";

/** Stock is held this long after an invoice is created; the invoice itself stays payable for 24 h. */
export const HOLD_MINUTES = 30;

/** VAT is included in every price; tax is shown for information only (10/110 of the total). */
export const VAT_RATE = 0.1;
export const vatIncluded = (totalMnt: number) => Math.round((totalMnt * VAT_RATE) / (1 + VAT_RATE));

export const SHIPPING = {
  ub_standard: { label: "Улаанбаатар — энгийн", mnt: 5_000, ubOnly: true },
  ub_express: { label: "Улаанбаатар — шуурхай (тухайн өдөр)", mnt: 12_000, ubOnly: true },
  rural: { label: "Орон нутаг", mnt: 15_000, ubOnly: false },
} as const;
export type ShippingMethod = keyof typeof SHIPPING;
/** Free standard delivery inside Ulaanbaatar at or above this subtotal (not rural, not express). */
export const FREE_SHIPPING_UB_MNT = 200_000;

export const GIFTS_UNDER_MNT = 150_000;

/**
 * Fabricated copy (editorial testimonials, mock AI summaries) shows only when SHOW_SAMPLE_CONTENT=true, and always
 * carries a "жишээ контент" label. Server-side only: the variable isn't exposed to the browser, so clients read false.
 */
export const showSampleContent = () => process.env.SHOW_SAMPLE_CONTENT === "true";
