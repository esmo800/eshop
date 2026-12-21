// Checkout pricing and input rules, shared by the checkout form (display) and the server (the only source of truth).
// Client-safe: no server imports.
import { z } from "zod";
import { REGIONS, UB_DISTRICTS, isUB } from "@/lib/address-data";
import { FREE_SHIPPING_UB_MNT, QPAY_MAX_MNT, QPAY_MIN_MNT, SHIPPING, vatIncluded, type ShippingMethod } from "@/lib/config";

/** Delivery methods offered for a region: UB gets standard and same-day; everywhere else the rural rate. */
export function methodsFor(region: string): ShippingMethod[] {
  return isUB(region) ? ["ub_standard", "ub_express"] : ["rural"];
}

/** Free delivery applies to UB standard only (express and rural always cost). */
export function shippingFor(method: ShippingMethod, subtotalMnt: number) {
  return method === "ub_standard" && subtotalMnt >= FREE_SHIPPING_UB_MNT ? 0 : SHIPPING[method].mnt;
}

export function priceOrder(lines: { priceMnt: number; qty: number }[], method: ShippingMethod) {
  const subtotalMnt = lines.reduce((n, l) => n + l.priceMnt * l.qty, 0);
  const shippingMnt = shippingFor(method, subtotalMnt);
  const totalMnt = subtotalMnt + shippingMnt;
  return { subtotalMnt, shippingMnt, totalMnt, taxMnt: vatIncluded(totalMnt), payable: totalMnt >= QPAY_MIN_MNT && totalMnt <= QPAY_MAX_MNT };
}

const text = (max: number, message: string) => z.string().trim().min(1, message).max(max, message);

export const CheckoutInput = z
  .object({
    name: text(100, "Нэрээ оруулна уу"),
    phone: z.string().trim().regex(/^\d{8}$/, "Утасны дугаар 8 оронтой байна"),
    region: z.enum(REGIONS, { error: "Аймаг/хотоо сонгоно уу" }),
    district: text(60, "Дүүрэг/сумаа оруулна уу"),
    khoroo: text(60, "Хороо/багаа оруулна уу"),
    line1: text(200, "Дэлгэрэнгүй хаягаа оруулна уу"),
    shippingMethod: z.enum(["ub_standard", "ub_express", "rural"]),
    ebarimtType: z.enum(["citizen", "business"]),
    ebarimtRegNo: z.string().trim().optional(),
    ebarimtConsumerNo: z.string().trim().optional(),
  })
  .superRefine((v, ctx) => {
    if (isUB(v.region) && !(UB_DISTRICTS as readonly string[]).includes(v.district))
      ctx.addIssue({ code: "custom", path: ["district"], message: "Дүүргээ жагсаалтаас сонгоно уу" });
    if (!methodsFor(v.region).includes(v.shippingMethod))
      ctx.addIssue({ code: "custom", path: ["shippingMethod"], message: "Энэ хаягт тохирох хүргэлтийг сонгоно уу" });
    if (v.ebarimtType === "business" && !/^\d{7}$/.test(v.ebarimtRegNo ?? ""))
      ctx.addIssue({ code: "custom", path: ["ebarimtRegNo"], message: "Байгууллагын регистр 7 оронтой байна" });
    if (v.ebarimtType === "citizen" && v.ebarimtConsumerNo && !/^\d{8}$/.test(v.ebarimtConsumerNo))
      ctx.addIssue({ code: "custom", path: ["ebarimtConsumerNo"], message: "eBarimt-ийн хэрэглэгчийн дугаар 8 оронтой байна" });
  });
export type CheckoutInput = z.infer<typeof CheckoutInput>;
