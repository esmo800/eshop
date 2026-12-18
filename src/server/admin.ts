"use server";

import { and, eq, notInArray } from "drizzle-orm";
import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import * as s from "@/db/schema";
import { requireAdmin } from "@/lib/auth/server";
import { sendOrderEmail } from "@/lib/email";
import { getAdminOrder } from "@/server/orders";

// Every action re-checks the admin role: server actions are public endpoints.

const mnt = z.number().int().min(0).max(100_000_000);
/** Server actions are public endpoints: TypeScript types are not checked at runtime, so ids are. */
const Id = z.number().int().positive();
const ProductInput = z.object({
  id: z.number().int().optional(),
  name: z.string().trim().min(1, "Product name is required").max(200),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Slug can only use lowercase letters, numbers and dashes")
    .max(200),
  category: z.string().min(1),
  brand: z.string().trim().max(100),
  status: z.enum(s.PRODUCT_STATUSES),
  description: z.string().trim().max(10_000),
  highlights: z.array(z.string().trim().min(1).max(300)).max(20),
  tags: z.array(z.string().trim().min(1).max(50)).max(30),
  specs: z.array(z.tuple([z.string().trim().min(1).max(100), z.string().trim().min(1).max(500)])).max(40),
  images: z.array(z.string().max(2000).regex(/^(\/|https:\/\/)/, "Images must be uploaded first")).max(20),
  video: z.string().max(2000).regex(/^(\/|https:\/\/)/, "The video must be uploaded first").optional(),
  seoTitle: z.string().trim().max(200),
  seoDescription: z.string().trim().max(500),
  variants: z
    .array(
      z.object({
        id: z.number().int().optional(),
        sku: z.string().trim().min(1, "Every variant needs a SKU").max(64),
        color: z.string().trim().max(100),
        size: z.string().trim().max(20),
        priceMnt: mnt.min(1, "Every variant needs a price"),
        compareAtMnt: mnt.optional(),
        stock: z.number().int().min(0).max(1_000_000),
        lowStockThreshold: z.number().int().min(0).max(10_000),
      }),
    )
    .min(1, "Add at least one variant")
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
  if (!category) return { error: "Pick a category" };
  const combos = p.variants.map((v) => `${v.color}|${v.size}`);
  if (new Set(combos).size !== combos.length) return { error: "Two variants have the same color and size" };

  try {
    const id = await db.transaction(async (tx) => {
      const existing = p.id ? (await tx.select({ colors: s.products.colors }).from(s.products).where(eq(s.products.id, p.id)))[0] : undefined;
      if (p.id && !existing) throw new UserError("This product no longer exists");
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
    if (code === "23505") return { error: constraint.includes("sku") ? "That SKU is already used by another variant" : "That slug is already taken" };
    console.error("[saveProduct]", err);
    return { error: "Couldn’t save the product. Please try again." };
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
  if (!v) throw new Error("Variant not found");
  updateTag("products");
}

const OrderUpdate = z.object({
  status: z.enum(s.ORDER_STATUSES),
  carrier: z.string().trim().max(50),
  trackingNumber: z.string().trim().max(100),
  notify: z.boolean(),
});

/**
 * Status / carrier / tracking edits. A status change appends to the order's timeline; moving to
 * Shipped or Delivered also emails the customer when `notify` is set.
 */
export async function updateOrder(orderId: number, input: z.infer<typeof OrderUpdate>) {
  const admin = await requireAdmin();
  orderId = Id.parse(orderId);
  const u = OrderUpdate.parse(input);
  const changed = await db.transaction(async (tx) => {
    const [before] = await tx.select({ status: s.orders.status }).from(s.orders).where(eq(s.orders.id, orderId)).for("update");
    if (!before) throw new Error("Order not found");
    await tx
      .update(s.orders)
      .set({ status: u.status, carrier: u.carrier || null, trackingNumber: u.trackingNumber || null, updatedAt: new Date() })
      .where(eq(s.orders.id, orderId));
    if (before.status !== u.status) await tx.insert(s.orderEvents).values({ orderId, status: u.status, actor: admin.name });
    return before.status !== u.status;
  });
  refresh();

  if (!changed || !u.notify || (u.status !== "shipped" && u.status !== "delivered")) return { emailed: false, emailError: null };
  const emailError = await sendOrderEmail(u.status, (await getAdminOrder(String(orderId)))!);
  return { emailed: !emailError, emailError };
}

/** Re-sends the order confirmation. Resolves to an error message, or null once sent. */
export async function resendConfirmation(orderId: number) {
  const order = await getAdminOrder(String(Id.parse(orderId))); // checks the admin role
  if (!order) throw new Error("Order not found");
  if (order.status === "pending") return "This order hasn’t been paid yet.";
  return sendOrderEmail("confirmation", order);
}

/**
 * Phase 0 placeholder. Phase 6 replaces this with the manual bank-transfer refund record
 * (docs/IMPLEMENTATION_PLAN.md §5.5): refunds row + bankReference, row lock, restock, email, eBarimt return.
 */
export async function refundOrder(orderId: number, amountMnt: number, restockSlugs: string[]): Promise<string | null> {
  await requireAdmin();
  void orderId;
  void amountMnt;
  void restockSlugs;
  return "Буцаалтын бүртгэл 6-р үе шатанд нэмэгдэнэ.";
}
