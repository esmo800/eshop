"use server";

import { createHash } from "node:crypto";
import { and, asc, eq, gt, gte, inArray, ne, sql } from "drizzle-orm";
import { revalidateTag } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import * as s from "@/db/schema";
import { getUser } from "@/lib/auth/server";
import { HOLD_MINUTES } from "@/lib/config";
import { pgErrorCode } from "@/lib/pg-error";
import { CheckoutInput, priceOrder } from "@/lib/pricing";
import { findCart } from "./cart-store";
import { cancelCheckout, releaseOrder } from "./checkout";
import { openInvoice, releaseExpiredHolds } from "./payments";

// Shopper-facing checkout actions. Every export here is a public endpoint: each one checks the session and
// ownership itself, validates its input at runtime, and takes prices from the database only.

type Result = { url: string } | { error: string; fieldErrors?: Record<string, string> } | { signIn: true };

const Id = z.number().int().positive();
const PAY_DOWN = "Төлбөрийн систем түр ажиллахгүй байна. Хэдэн минутын дараа дахин оролдоно уу.";
class UserError extends Error {}

/** At most `max` calls per user per minute, counted in ai_usage (one row per user, action and minute). */
async function overLimit(userId: string, action: string, max: number) {
  const minute = new Date().toISOString().slice(0, 16);
  const [row] = await db
    .insert(s.aiUsage)
    .values({ visitorId: `user:${userId}`, feature: `${action}@${minute}`, count: 1 })
    .onConflictDoUpdate({ target: [s.aiUsage.visitorId, s.aiUsage.feature, s.aiUsage.day], set: { count: sql`${s.aiUsage.count} + 1` } })
    .returning({ count: s.aiUsage.count });
  return row.count > max;
}

export async function startCheckout(raw: unknown): Promise<Result> {
  const user = await getUser();
  if (!user) return { signIn: true };
  const parsed = CheckoutInput.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors = Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message]));
    return { error: "Мэдээллээ шалгана уу.", fieldErrors };
  }
  const input = parsed.data;
  if (await overLimit(user.id, "checkout", 5)) return { error: "Хэт олон оролдлого хийлээ. Нэг минутын дараа дахин оролдоно уу." };

  const cartId = await findCart(false);
  if (!cartId) return { error: "Таны сагс хоосон байна." };
  // An expired hold not yet released by the cron would still own this bag's hash (orders_pending_cart_unique).
  await releaseExpiredHolds(user.id);

  let created: { orderId: number; paymentId: number } | { existing: number };
  try {
    created = await db.transaction(async (tx) => {
      const lines = await tx
        .select({
          variantId: s.productVariants.id,
          productId: s.products.id,
          name: s.products.name,
          sku: s.productVariants.sku,
          color: s.productVariants.color,
          size: s.productVariants.size,
          priceMnt: s.productVariants.priceMnt,
          qty: s.cartItems.qty,
          colors: s.products.colors,
          image: sql<string | null>`(select url from product_media m where m.product_id = ${s.products.id} and m.type = 'image' order by m.position limit 1)`,
        })
        .from(s.cartItems)
        .innerJoin(s.productVariants, eq(s.productVariants.id, s.cartItems.variantId))
        .innerJoin(s.products, eq(s.products.id, s.productVariants.productId))
        .where(and(eq(s.cartItems.cartId, cartId), eq(s.products.status, "active")))
        .orderBy(asc(s.cartItems.variantId));
      if (!lines.length) throw new UserError("Таны сагс хоосон байна.");

      const price = priceOrder(lines, input.shippingMethod);
      if (!price.payable) throw new UserError("Захиалгын дүн QPay-ээр төлөх боломжтой хэмжээнээс хэтэрсэн байна.");
      const cartHash = createHash("sha256")
        .update(JSON.stringify([lines.map((l) => [l.variantId, l.qty, l.priceMnt]), input, price.totalMnt]))
        .digest("hex");

      // The same bag submitted again (double click, back button): go back to the order already holding it.
      const [same] = await tx
        .select({ id: s.orders.id })
        .from(s.orders)
        .where(and(eq(s.orders.userId, user.id), eq(s.orders.status, "pending"), eq(s.orders.cartHash, cartHash), gt(s.orders.holdExpiresAt, new Date())));
      if (same) return { existing: same.id };

      for (const l of lines) {
        const [held] = await tx
          .update(s.productVariants)
          .set({ stock: sql`${s.productVariants.stock} - ${l.qty}` })
          .where(and(eq(s.productVariants.id, l.variantId), gte(s.productVariants.stock, l.qty)))
          .returning({ id: s.productVariants.id });
        if (!held) {
          const [{ stock }] = await tx.select({ stock: s.productVariants.stock }).from(s.productVariants).where(eq(s.productVariants.id, l.variantId));
          throw new UserError(stock ? `${l.name}: нөөцөд ердөө ${stock} үлдсэн. Тоогоо багасгана уу.` : `${l.name} дөнгөж дууслаа.`);
        }
      }

      const address = { name: input.name, phone: input.phone, region: input.region, district: input.district, khoroo: input.khoroo, line1: input.line1 };
      const [o] = await tx
        .insert(s.orders)
        .values({
          userId: user.id,
          email: user.email,
          phone: input.phone,
          subtotalMnt: price.subtotalMnt,
          shippingMnt: price.shippingMnt,
          taxMnt: price.taxMnt,
          totalMnt: price.totalMnt,
          shippingAddress: address,
          shippingMethod: input.shippingMethod,
          cartHash,
          holdExpiresAt: new Date(Date.now() + HOLD_MINUTES * 60_000),
          ebarimtType: input.ebarimtType,
          ebarimtRegNo: input.ebarimtType === "business" ? input.ebarimtRegNo : null,
          ebarimtConsumerNo: input.ebarimtType === "citizen" ? input.ebarimtConsumerNo || null : null,
        })
        .returning({ id: s.orders.id });
      await tx.insert(s.orderItems).values(
        lines.map((l) => ({
          orderId: o.id,
          productId: l.productId,
          variantId: l.variantId,
          name: l.name,
          sku: l.sku,
          options: [l.color, l.size].filter(Boolean).join(" · ") || null,
          imageUrl: l.colors.find((c) => c.name === l.color)?.image ?? l.image ?? "",
          unitPriceMnt: l.priceMnt,
          qty: l.qty,
        })),
      );
      await tx.insert(s.orderEvents).values({ orderId: o.id, status: "pending", actor: "Customer" });
      const [p] = await tx
        .insert(s.payments)
        .values({ orderId: o.id, idempotencyKey: `order-${o.id}-1`, amountMnt: price.totalMnt })
        .returning({ id: s.payments.id });
      return { orderId: o.id, paymentId: p.id };
    });
  } catch (err) {
    if (err instanceof UserError) return { error: err.message };
    // orders_pending_cart_unique: a concurrent submit of the same bag won the race.
    if (pgErrorCode(err) === "23505") {
      const [o] = await db.select({ id: s.orders.id }).from(s.orders).where(and(eq(s.orders.userId, user.id), eq(s.orders.status, "pending"))).limit(1);
      if (o) return { url: `/checkout/pay/${o.id}` };
    }
    throw err;
  }
  if ("existing" in created) return { url: `/checkout/pay/${created.existing}` };
  revalidateTag("products", "max");

  // Older pending orders (a different bag) give their stock back: one open checkout per shopper.
  const stale = await db
    .select({ id: s.orders.id })
    .from(s.orders)
    .where(and(eq(s.orders.userId, user.id), eq(s.orders.status, "pending"), ne(s.orders.id, created.orderId)));
  for (const o of stale) await releaseOrder(o.id, "Шинэ захиалга эхэлсэн", "Customer");

  const opened = await openInvoice(created.paymentId, { interactive: true });
  if (opened === "failed") return { error: PAY_DOWN };
  return { url: `/checkout/pay/${created.orderId}` }; // "pending" too: the pay page offers a retry
}

/** "Дахин оролдох" on the pay page when the invoice couldn't be created yet. */
export async function retryInvoice(orderId: number): Promise<{ error?: string }> {
  const user = await getUser();
  if (!user) return { error: "Нэвтэрнэ үү." };
  if (await overLimit(user.id, "retry", 10)) return { error: "Хэт олон оролдлого. Түр хүлээнэ үү." };
  const [p] = await db
    .select({ id: s.payments.id })
    .from(s.payments)
    .innerJoin(s.orders, eq(s.orders.id, s.payments.orderId))
    .where(and(eq(s.orders.id, Id.parse(orderId)), eq(s.orders.userId, user.id), eq(s.orders.status, "pending"), inArray(s.payments.status, ["creating"])));
  if (!p) return {};
  const r = await openInvoice(p.id, { interactive: true });
  return r === "open" ? {} : { error: r === "failed" ? PAY_DOWN : "Төлбөрийн систем хариу өгсөнгүй. Дахин оролдоно уу." };
}

/** "Цуцлах" on the pay page: the stock goes back now. A payment that still arrives is handled as late (§5.3). */
export async function cancelMyOrder(orderId: number) {
  const user = await getUser();
  if (!user) return;
  await cancelCheckout(Id.parse(orderId), user.id);
}
