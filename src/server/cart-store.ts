import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { z } from "zod";
import { db } from "@/db";
import * as s from "@/db/schema";
import { getUser } from "@/lib/auth/server";

// Guest carts live behind an httpOnly cart_id cookie. A signed-in user's cart is found by user id; the first
// read after sign-in claims or merges the guest cart (PLAN.md "Cart merge"), so no auth hook is needed.

const COOKIE = "cart_id";
const uuid = z.uuid();

export async function findCart(create: boolean): Promise<string | null> {
  const [user, jar] = await Promise.all([getUser(), cookies()]);
  const cookieId = jar.get(COOKIE)?.value;
  // Only an unowned cart may be reached through the cookie.
  const guest = uuid.safeParse(cookieId).success
    ? (await db.select({ id: s.carts.id }).from(s.carts).where(and(eq(s.carts.id, cookieId!), isNull(s.carts.userId))))[0]?.id
    : undefined;

  if (!user) {
    if (guest || !create) return guest ?? null;
    const [cart] = await db.insert(s.carts).values({}).returning({ id: s.carts.id });
    jar.set(COOKIE, cart.id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
    return cart.id;
  }

  let mine = (await db.select({ id: s.carts.id }).from(s.carts).where(eq(s.carts.userId, user.id)))[0]?.id;
  if (guest && !mine) {
    // First sign-in with a guest cart: it simply becomes theirs. If a concurrent request (a second render, a
    // prefetch) claimed it first, this update matches nothing, so read back the cart that request claimed.
    mine =
      (await db.update(s.carts).set({ userId: user.id, updatedAt: new Date() }).where(and(eq(s.carts.id, guest), isNull(s.carts.userId))).returning({ id: s.carts.id }))[0]?.id ??
      (await db.select({ id: s.carts.id }).from(s.carts).where(eq(s.carts.userId, user.id)))[0]?.id;
  } else if (guest && mine) {
    // One statement: moving rows with DELETE … RETURNING can't double-count if two requests merge at once.
    await db.execute(sql`
      with moved as (delete from cart_items where cart_id = ${guest} returning variant_id, qty)
      insert into cart_items (cart_id, variant_id, qty) select ${mine}, variant_id, qty from moved
      on conflict (cart_id, variant_id) do update set qty = least(cart_items.qty + excluded.qty, 99)`);
    await db.delete(s.carts).where(and(eq(s.carts.id, guest), isNull(s.carts.userId)));
  }
  if (cookieId) {
    try {
      jar.delete(COOKIE);
    } catch {
      // Rendering can't write cookies; the stale id points at a claimed/deleted cart and is ignored until an action clears it.
    }
  }
  if (!mine && create) {
    mine = (
      await db
        .insert(s.carts)
        .values({ userId: user.id })
        .onConflictDoUpdate({ target: s.carts.userId, set: { updatedAt: new Date() } })
        .returning({ id: s.carts.id })
    )[0].id;
  }
  return mine ?? null;
}
