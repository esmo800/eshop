"use server";

import { and, eq, isNull, notInArray, sql } from "drizzle-orm";
import { refresh, updateTag } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import * as s from "@/db/schema";
import { requireAdmin } from "@/lib/auth/server";
import { orderStatusLabel } from "@/lib/catalog";
import { sendOrderEmail } from "@/lib/email";
import { CARRIERS, REFUNDABLE, canMoveTo } from "@/lib/order-flow";
import { pgErrorCode } from "@/lib/pg-error";
import { formatPrice } from "@/lib/utils";
import { adjustAfterRefund, issueReceipt, returnReceipts } from "@/server/ebarimt";
import { getAdminOrder } from "@/server/orders";

// Every action re-checks the admin role: server actions are public endpoints.

const mnt = z.number().int().min(0).max(100_000_000);
/** Server actions are public endpoints: TypeScript types are not checked at runtime, so ids are. */
const Id = z.number().int().positive();
const ProductInput = z.object({
  id: z.number().int().optional(),
  name: z.string().trim().min(1, "Барааны нэр заавал").max(200),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Slug-д зөвхөн латин жижиг үсэг, тоо, зураас ашиглана")
    .max(200),
  category: z.string().min(1),
  brand: z.string().trim().max(100),
  status: z.enum(s.PRODUCT_STATUSES),
  description: z.string().trim().max(10_000),
  highlights: z.array(z.string().trim().min(1).max(300)).max(20),
  tags: z.array(z.string().trim().min(1).max(50)).max(30),
  specs: z.array(z.tuple([z.string().trim().min(1).max(100), z.string().trim().min(1).max(500)])).max(40),
  images: z.array(z.string().max(2000).regex(/^(\/|https:\/\/)/, "Зургаа эхлээд байршуулна уу")).max(20),
  video: z.string().max(2000).regex(/^(\/|https:\/\/)/, "Видеогоо эхлээд байршуулна уу").optional(),
  seoTitle: z.string().trim().max(200),
  seoDescription: z.string().trim().max(500),
  variants: z
    .array(
      z.object({
        id: z.number().int().optional(),
        sku: z.string().trim().min(1, "Хувилбар бүрд SKU хэрэгтэй").max(64),
        color: z.string().trim().max(100),
        size: z.string().trim().max(20),
        priceMnt: mnt.min(1, "Хувилбар бүрд үнэ хэрэгтэй"),
        compareAtMnt: mnt.optional(),
        stock: z.number().int().min(0).max(1_000_000),
        lowStockThreshold: z.number().int().min(0).max(10_000),
      }),
    )
    .min(1, "Дор хаяж нэг хувилбар нэмнэ үү")
    .max(100),
});
export type ProductInput = z.infer<typeof ProductInput>;

const NEUTRAL_HEX = "#d6cfc4";

/** Create or update a product with its variants and images, in one transaction. */
export async function saveProduct(input: ProductInput): Promise<{ id?: number; error?: string }> {
  await requireAdmin();
  const parsed = ProductInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const p = parsed.data;

  const [category] = await db.select({ id: s.categories.id }).from(s.categories).where(eq(s.categories.slug, p.category));
  if (!category) return { error: "Ангиллаа сонгоно уу" };
  const combos = p.variants.map((v) => `${v.color}|${v.size}`);
  if (new Set(combos).size !== combos.length) return { error: "Хоёр хувилбар ижил өнгө, хэмжээтэй байна" };

  try {
    const id = await db.transaction(async (tx) => {
      const existing = p.id ? (await tx.select({ colors: s.products.colors }).from(s.products).where(eq(s.products.id, p.id)))[0] : undefined;
      if (p.id && !existing) throw new UserError("Энэ бараа устсан байна");
      // Keep swatch hex/images for colors that still exist; new color names get a neutral swatch.
      const colors = [...new Set(p.variants.map((v) => v.color).filter(Boolean))].map(
        (name) => existing?.colors.find((c) => c.name === name) ?? { name, hex: NEUTRAL_HEX },
      );
      const values = {
        slug: p.slug,
        name: p.name,
        description: p.description,
        highlights: p.highlights,
        categoryId: category.id,
        brand: p.brand,
        tags: p.tags,
        specs: p.specs,
        colors,
        status: p.status,
        seoTitle: p.seoTitle || null,
        seoDescription: p.seoDescription || null,
        updatedAt: new Date(),
      };
      const id = p.id
        ? (await tx.update(s.products).set(values).where(eq(s.products.id, p.id)).returning({ id: s.products.id }))[0].id
        : (await tx.insert(s.products).values(values).returning({ id: s.products.id }))[0].id;

      // Variants: drop removed rows (cart lines cascade; order history keeps its snapshot), update the rest, insert new ones.
      const keep = p.variants.flatMap((v) => (v.id ? [v.id] : []));
      await tx.delete(s.productVariants).where(and(eq(s.productVariants.productId, id), keep.length ? notInArray(s.productVariants.id, keep) : undefined));
      for (const [position, v] of p.variants.entries()) {
        const row = {
          sku: v.sku.toUpperCase(),
          color: v.color || null,
          size: v.size || null,
          priceMnt: v.priceMnt,
          compareAtMnt: v.compareAtMnt || null,
          stock: v.stock,
          lowStockThreshold: v.lowStockThreshold,
          position,
        };
        if (v.id) await tx.update(s.productVariants).set(row).where(and(eq(s.productVariants.id, v.id), eq(s.productVariants.productId, id)));
        else await tx.insert(s.productVariants).values({ ...row, productId: id });
      }

      // Media: replace with what was submitted (images in order, then the one video).
      await tx.delete(s.productMedia).where(eq(s.productMedia.productId, id));
      const media = [
        ...p.images.map((url, position) => ({ productId: id, url, alt: p.name, position })),
        ...(p.video ? [{ productId: id, url: p.video, alt: p.name, type: "video" as const, position: 0 }] : []),
      ];
      if (media.length) await tx.insert(s.productMedia).values(media);
      return id;
    });
    updateTag("products");
    return { id };
  } catch (err) {
    if (err instanceof UserError) return { error: err.message };
    const e = err as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
    const code = e.code ?? e.cause?.code;
    const constraint = e.constraint ?? e.cause?.constraint ?? "";
    if (code === "23505") return { error: constraint.includes("sku") ? "Энэ SKU өөр хувилбарт ашиглагдсан байна" : "Энэ slug аль хэдийн ашиглагдсан" };
    console.error("[saveProduct]", err);
    return { error: "Барааг хадгалж чадсангүй. Дахин оролдоно уу." };
  }
}

class UserError extends Error {}

export async function setProductStatus(id: number, status: s.ProductStatus) {
  await requireAdmin();
  await db.update(s.products).set({ status: z.enum(s.PRODUCT_STATUSES).parse(status), updatedAt: new Date() }).where(eq(s.products.id, Id.parse(id)));
  updateTag("products");
}

export async function setVariantStock(variantId: number, stock: number) {
  await requireAdmin();
  const n = z.number().int().min(0).max(1_000_000).parse(stock);
  const [v] = await db.update(s.productVariants).set({ stock: n }).where(eq(s.productVariants.id, Id.parse(variantId))).returning({ sku: s.productVariants.sku });
  if (!v) throw new Error("Хувилбар олдсонгүй");
  updateTag("products");
}

const OrderUpdate = z.object({
  status: z.enum(s.ORDER_STATUSES),
  carrier: z.union([z.enum(CARRIERS), z.literal("")]),
  trackingNumber: z.string().trim().max(100), // tracking number, or the driver's phone
  notify: z.boolean(),
});

/**
 * Fulfilment: one step forwards at a time (paid → processing → shipped → delivered), plus carrier/tracking edits.
 * Anything else (back to paid, to cancelled or refunded, skipping a step) is refused here, not only hidden in the UI.
 * Moving to shipped or delivered emails the customer when `notify` is set.
 */
export async function updateOrder(orderId: number, input: z.infer<typeof OrderUpdate>) {
  const admin = await requireAdmin();
  orderId = Id.parse(orderId);
  const u = OrderUpdate.parse(input);
  const result = await db.transaction(async (tx) => {
    const [before] = await tx.select({ status: s.orders.status }).from(s.orders).where(eq(s.orders.id, orderId)).for("update");
    if (!before) return { error: "Захиалга олдсонгүй." };
    if (!canMoveTo(before.status, u.status))
      return { error: `«${orderStatusLabel[before.status]}» төлвөөс «${orderStatusLabel[u.status]}» руу шилжүүлэх боломжгүй.` };
    if (u.status === "shipped" && before.status !== "shipped" && !u.carrier) return { error: "Хүргэлтэд гаргахын өмнө хүргэгчээ сонгоно уу." };
    await tx
      .update(s.orders)
      .set({ status: u.status, carrier: u.carrier || null, trackingNumber: u.trackingNumber || null, updatedAt: new Date() })
      .where(eq(s.orders.id, orderId));
    if (before.status !== u.status) await tx.insert(s.orderEvents).values({ orderId, status: u.status, actor: admin.name });
    return { changed: before.status !== u.status };
  });
  if ("error" in result) return { error: result.error, emailed: false, emailError: null };
  refresh();

  if (!result.changed || !u.notify || (u.status !== "shipped" && u.status !== "delivered")) return { emailed: false, emailError: null };
  const emailError = await sendOrderEmail(u.status, (await getAdminOrder(String(orderId)))!);
  return { emailed: !emailError, emailError };
}

/** Re-sends the order confirmation. Resolves to an error message, or null once sent. */
export async function resendConfirmation(orderId: number) {
  const order = await getAdminOrder(String(Id.parse(orderId))); // checks the admin role
  if (!order) return "Захиалга олдсонгүй.";
  if (order.status === "pending" || order.status === "cancelled") return "Энэ захиалга төлөгдөөгүй байна.";
  return sendOrderEmail("confirmation", order);
}

const RefundInput = z.object({
  amountMnt: mnt.min(1, "Дүн 1₮-өөс их байна"),
  bankReference: z.string().trim().min(3, "Банкны гүйлгээний дугаараа оруулна уу").max(100),
  reason: z.string().trim().min(3, "Шалтгаанаа бичнэ үү").max(500),
  restock: z.array(z.object({ itemId: Id, qty: z.number().int().min(1).max(10_000) })).max(100),
});
export type RefundInput = z.infer<typeof RefundInput>;
class RefundError extends Error {}

/**
 * Records a refund the admin has ALREADY paid by bank transfer (this moves no money): docs/IMPLEMENTATION_PLAN.md §5.5.
 * Locks the order, keeps the total refunded within what was paid, puts chosen lines back in stock (each unit once),
 * and moves the order to refunded / partially_refunded. A late payment that couldn't be fulfilled (paid_needs_refund)
 * is refunded the same way. Then: customer email and the eBarimt correction, after the response.
 */
export async function refundOrder(orderId: number, input: RefundInput): Promise<{ error: string } | { ok: true; status: s.OrderStatus }> {
  const admin = await requireAdmin();
  orderId = Id.parse(orderId);
  const parsed = RefundInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const r = parsed.data;

  let outcome: { status: s.OrderStatus; restocked: boolean };
  try {
    outcome = await db.transaction(async (tx) => {
      const [o] = await tx.select().from(s.orders).where(eq(s.orders.id, orderId)).for("update");
      if (!o) throw new RefundError("Захиалга олдсонгүй.");
      const [late] = await tx
        .select({ amountMnt: s.payments.amountMnt })
        .from(s.payments)
        .where(and(eq(s.payments.orderId, orderId), eq(s.payments.status, "paid_needs_refund")))
        .limit(1);
      const lateOnly = o.status === "cancelled" && !!late;
      if (!REFUNDABLE.includes(o.status) && !lateOnly) throw new RefundError(`«${orderStatusLabel[o.status]}» захиалгад буцаалт хийх боломжгүй.`);
      const paidMnt = lateOnly ? late.amountMnt : o.totalMnt;
      const leftMnt = paidMnt - o.refundedMnt;
      if (r.amountMnt > leftMnt) throw new RefundError(`Буцаах боломжтой дүн ${formatPrice(leftMnt)}.`);
      if (lateOnly && r.restock.length) throw new RefundError("Энэ захиалгын бараа нөөцөд аль хэдийн буцсан.");

      for (const line of r.restock) {
        const [item] = await tx
          .update(s.orderItems)
          .set({ restockedQty: sql`${s.orderItems.restockedQty} + ${line.qty}` })
          .where(and(eq(s.orderItems.id, line.itemId), eq(s.orderItems.orderId, orderId), sql`${s.orderItems.restockedQty} + ${line.qty} <= ${s.orderItems.qty}`))
          .returning({ variantId: s.orderItems.variantId, name: s.orderItems.name });
        if (!item) throw new RefundError("Нөөцөд буцаах тоо захиалсан тооноос хэтэрсэн байна.");
        if (item.variantId)
          await tx.update(s.productVariants).set({ stock: sql`${s.productVariants.stock} + ${line.qty}` }).where(eq(s.productVariants.id, item.variantId));
      }

      await tx.insert(s.refunds).values({ orderId, amountMnt: r.amountMnt, reason: r.reason, bankReference: r.bankReference, createdBy: admin.name });
      const refundedMnt = o.refundedMnt + r.amountMnt;
      const status: s.OrderStatus = refundedMnt >= paidMnt ? "refunded" : "partially_refunded";
      await tx.update(s.orders).set({ refundedMnt, status, updatedAt: new Date() }).where(eq(s.orders.id, orderId));
      await tx.insert(s.orderEvents).values({
        orderId,
        status,
        note: `Банкаар ${formatPrice(r.amountMnt)} буцаасан · гүйлгээ ${r.bankReference} · ${r.reason}`,
        actor: admin.name,
      });
      if (status === "refunded")
        await tx
          .update(s.adminAlerts)
          .set({ resolvedAt: new Date() })
          .where(and(eq(s.adminAlerts.orderId, orderId), eq(s.adminAlerts.code, "PAID_NEEDS_REFUND"), isNull(s.adminAlerts.resolvedAt)));
      return { status, restocked: r.restock.length > 0 };
    });
  } catch (err) {
    if (err instanceof RefundError) return { error: err.message };
    if (pgErrorCode(err) === "23505") return { error: "Энэ гүйлгээний дугаараар буцаалт аль хэдийн бүртгэгдсэн." };
    throw err;
  }

  if (outcome.restocked) updateTag("products");
  refresh();
  after(async () => {
    const order = await getAdminOrder(String(orderId));
    if (order) await sendOrderEmail("refunded", order, r.amountMnt);
    await adjustAfterRefund(orderId);
  });
  return { ok: true, status: outcome.status };
}

/** "eBarimt олгох": orders paid before eBarimt was switched on, or after a failed attempt was sorted out. */
export async function issueEbarimt(orderId: number): Promise<string | null> {
  await requireAdmin();
  const r = await issueReceipt(Id.parse(orderId));
  refresh();
  if (!r.ok) return r.error;
  return r.status === "pending" ? "eBarimt-ийн хариу тодорхойгүй байна. Систем ижил түлхүүрээр дахин оролдоно." : null;
}

/** Retries returning the order's issued receipts (after EBARIMT_RETURN_FAILED). */
export async function returnEbarimt(orderId: number): Promise<string | null> {
  await requireAdmin();
  const error = await returnReceipts(Id.parse(orderId));
  refresh();
  return error;
}

export async function resolveAlert(alertId: number) {
  await requireAdmin();
  await db.update(s.adminAlerts).set({ resolvedAt: new Date() }).where(and(eq(s.adminAlerts.id, Id.parse(alertId)), isNull(s.adminAlerts.resolvedAt)));
  refresh();
}
