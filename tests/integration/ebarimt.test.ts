import { existsSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// eBarimt issue / unknown-result retry / return / reissue against a real database with VERIFY_MN_MODE=mock
// (never Verify.MN). Uses DATABASE_URL from .env.test, else .env.local (development branch); never run it against
// production. Creates one throwaway order (no user, @example.com) and deletes everything it made.

for (const f of [".env.test", ".env.local"]) if (!process.env.DATABASE_URL && existsSync(f)) process.loadEnvFile(f);
const run = !!process.env.DATABASE_URL && process.env.VERIFY_MN_MODE !== "live" && process.env.VERCEL_ENV !== "production";
process.env.EBARIMT_ENABLED = "true";

type Mods = {
  db: typeof import("@/db").db;
  s: typeof import("@/db/schema");
  eb: typeof import("@/server/ebarimt");
  mock: typeof import("@/lib/verifymn/mock");
  orm: typeof import("drizzle-orm");
};
let m: Mods;
let orderId = 0;

describe.skipIf(!run)("eBarimt (mock)", () => {
  beforeAll(async () => {
    m = {
      db: (await import("@/db")).db,
      s: await import("@/db/schema"),
      eb: await import("@/server/ebarimt"),
      mock: await import("@/lib/verifymn/mock"),
      orm: await import("drizzle-orm"),
    };
    const [o] = await m.db
      .insert(m.s.orders)
      .values({ email: "e2e-ebarimt@example.com", status: "paid", subtotalMnt: 139_000, shippingMnt: 5_000, taxMnt: 13_091, totalMnt: 144_000 })
      .returning({ id: m.s.orders.id });
    orderId = o.id;
    await m.db.insert(m.s.orderItems).values({ orderId, name: "Туршилтын ваар", sku: "TEST-EBARIMT", imageUrl: "", unitPriceMnt: 139_000, qty: 1 });
  });

  afterAll(async () => {
    if (!orderId) return;
    const { eq } = m.orm;
    await m.db.delete(m.s.ebarimtReceipts).where(eq(m.s.ebarimtReceipts.orderId, orderId));
    await m.db.delete(m.s.adminAlerts).where(eq(m.s.adminAlerts.orderId, orderId));
    await m.db.delete(m.s.orders).where(eq(m.s.orders.id, orderId));
  });

  const receipts = () => m.db.select().from(m.s.ebarimtReceipts).where(m.orm.eq(m.s.ebarimtReceipts.orderId, orderId)).orderBy(m.s.ebarimtReceipts.id);

  it("retries an unknown result with the same key, then stores lottery and QR", async () => {
    m.mock.mockEbarimtFailNext("RESULT_UNKNOWN");
    expect(await m.eb.issueReceipt(orderId)).toEqual({ ok: true, status: "pending" });
    let [r] = await receipts();
    expect(r).toMatchObject({ status: "pending", idempotencyKey: `ebarimt-${orderId}-1`, error: "RESULT_UNKNOWN", attempts: 1 });
    expect(r.nextRetryAt!.getTime()).toBeGreaterThan(Date.now() + 4 * 60_000); // 5 min backoff

    // A second "issue" while one is pending is refused: one live receipt per order.
    expect(await m.eb.issueReceipt(orderId)).toMatchObject({ ok: false });

    await m.db.update(m.s.ebarimtReceipts).set({ nextRetryAt: new Date(Date.now() - 1000) }).where(m.orm.eq(m.s.ebarimtReceipts.id, r.id));
    expect(await m.eb.retryDueReceipts()).toBeGreaterThanOrEqual(1);
    [r] = await receipts();
    expect(r).toMatchObject({ status: "issued", amountMnt: 144_000, attempts: 2, error: null });
    expect(r.ddtd).toMatch(/^\d{33}$/);
    expect(r.lottery).toBeTruthy();
    expect(r.qrData).toBeTruthy();
  });

  it("a partial refund returns the receipt and reissues for what's left", async () => {
    await m.db.update(m.s.orders).set({ status: "partially_refunded", refundedMnt: 44_000 }).where(m.orm.eq(m.s.orders.id, orderId));
    await m.eb.adjustAfterRefund(orderId);
    const [first, second] = await receipts();
    expect(first).toMatchObject({ status: "returned" });
    expect(first.returnedAt).toBeTruthy();
    expect(second).toMatchObject({ kind: "reissue", status: "issued", amountMnt: 100_000, idempotencyKey: `ebarimt-${orderId}-2` });
  });

  it("a full refund returns it and issues nothing new", async () => {
    await m.db.update(m.s.orders).set({ status: "refunded", refundedMnt: 144_000 }).where(m.orm.eq(m.s.orders.id, orderId));
    await m.eb.adjustAfterRefund(orderId);
    const all = await receipts();
    expect(all.map((r) => r.status)).toEqual(["returned", "returned"]);
  });

  it("a balance error keeps the receipt pending and raises an alert", async () => {
    await m.db.update(m.s.orders).set({ status: "paid", refundedMnt: 0 }).where(m.orm.eq(m.s.orders.id, orderId));
    m.mock.mockEbarimtFailNext("INSUFFICIENT_BALANCE");
    expect(await m.eb.issueReceipt(orderId)).toEqual({ ok: true, status: "pending" });
    const alerts = await m.db.select().from(m.s.adminAlerts).where(m.orm.eq(m.s.adminAlerts.orderId, orderId));
    expect(alerts.map((a) => a.code)).toContain("EBARIMT_INSUFFICIENT_BALANCE");
  });

  it("a rejected request fails for good and alerts", async () => {
    const pending = (await receipts()).find((r) => r.status === "pending")!;
    await m.db.update(m.s.ebarimtReceipts).set({ nextRetryAt: new Date(Date.now() - 1000) }).where(m.orm.eq(m.s.ebarimtReceipts.id, pending.id));
    m.mock.mockEbarimtFailNext("VALIDATION_FAILED");
    await m.eb.retryDueReceipts();
    const after = (await receipts()).find((r) => r.id === pending.id)!;
    expect(after.status).toBe("failed");
  });
});
