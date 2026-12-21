import { createHmac, randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "@neondatabase/serverless";

// Phase 5: checkout → QPay invoice → payment, against `next dev` with VERIFY_MN_MODE=mock (no real money, no Verify.MN).
// The mock "bank" is /api/verify/mock/pay, which marks the mock invoice PAID and sends a signed callback like Verify.MN.
// One throwaway account per project; afterAll gives back any stock its orders still hold and deletes everything it made.

// Each test runs a whole checkout (and polling waits up to ~20 s), slower when other specs share the dev server.
test.describe.configure({ mode: "serial", timeout: 90_000 });

const email = `e2e-${randomUUID().slice(0, 8)}@example.com`;
const password = `E2e-${randomUUID()}`;
const VASE = { slug: "dune-stoneware-vase" };
// The mobile project runs alongside desktop: it buys something else so stock counts don't race.
// Only the needs-refund test buys this, and only that test sets its stock to 0 (briefly; see there).
const THROW = { slug: "waffle-wool-throw" };
const BEANIE = { slug: "cashmere-rib-beanie", total: "94,000₮" }; // 89,000₮ + 5,000₮ delivery
const MOCK_SECRET = "mock-callback-secret-not-for-production"; // src/lib/verifymn/mock.ts

const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL });
const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows as T[];

let page: Page;
let userId = "";

test.beforeAll(async ({ browser }, info) => {
  page = await browser.newPage({ baseURL: info.project.use.baseURL, ...info.project.use });
  await page.goto("/auth/sign-up?next=/");
  await page.getByLabel("Овог нэр").fill("E2E Checkout");
  await page.getByLabel("Имэйл").fill(email);
  await page.getByLabel("Нууц үг").fill(password);
  await page.getByRole("button", { name: "Бүртгүүлэх" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  [{ id: userId }] = await q<{ id: string }>(`select id from neon_auth."user" where email = $1`, [email]);
});

test.afterAll(async () => {
  await page?.close();
  if (userId) {
    const ids = (await q<{ id: number }>(`select id from orders where user_id = $1`, [userId])).map((r) => r.id);
    if (ids.length) {
      // Orders that still hold stock (pending/paid) give it back, so test runs don't drain the catalog.
      await q(
        `update product_variants v set stock = v.stock + x.qty
           from (select i.variant_id, sum(i.qty)::int qty from order_items i join orders o on o.id = i.order_id
                 where o.id = any($1) and o.status <> 'cancelled' group by i.variant_id) x
          where v.id = x.variant_id`,
        [ids],
      );
      await q(`delete from payment_events where order_id = any($1)`, [ids]);
      await q(`delete from admin_alerts where order_id = any($1)`, [ids]);
      await q(`delete from payments where order_id = any($1)`, [ids]);
      await q(`delete from orders where id = any($1)`, [ids]);
    }
    await q(`delete from ai_usage where visitor_id = $1`, [`user:${userId}`]);
  }
  await q(`delete from neon_auth."user" where email = $1`, [email]);
  await pool.end();
});

test("pay with QPay (mock): callback marks the order paid", async () => {
  const item = test.info().project.name === "desktop" ? { slug: VASE.slug, total: "144,000₮" } : BEANIE;
  await addToBag(item.slug);
  const stockBefore = await stockOf(item.slug);
  const orderId = await checkout();
  expect(await stockOf(item.slug)).toBe(stockBefore - 1); // held while unpaid

  await expect(page.getByTestId("pay-total")).toHaveText(item.total);
  await expect(page.getByTestId("mock-qr")).toBeVisible();
  await page.getByRole("button", { name: "Төлсөнд тооцох" }).click();
  await page.waitForURL((u) => u.pathname === "/checkout/success");
  await expect(page.getByText("Төлбөр баталгаажлаа")).toBeVisible();

  expect(await orderState(orderId)).toEqual({ order: "paid", payment: "paid" });
  expect(await stockOf(item.slug)).toBe(stockBefore - 1); // taken, not given back
  expect(await bagCount()).toBe(0);
});

test("the same callback twice settles once; bad signatures are refused", async ({ request }) => {
  test.skip(test.info().project.name !== "desktop", "one run is enough");
  const [o] = await q<{ order_id: number; invoice_id: string; amount_mnt: number }>(
    `select p.order_id, p.invoice_id, p.amount_mnt from payments p join orders o on o.id = p.order_id where o.user_id = $1 and p.status = 'paid' order by p.id desc limit 1`,
    [userId],
  );
  const path = `/api/verify/qpay/callback?order=${o.order_id}&invoiceId=${o.invoice_id}&status=PAID&amount=${o.amount_mnt}&paidAt=2026-12-21T00%3A00%3A00Z`;
  const t = Math.floor(Date.now() / 1000);
  const sign = (secret: string, ts = t, p = path) => `t=${ts},s=${createHmac("sha256", secret).update(`${ts}.${p}`).digest("hex")}`;

  for (let i = 0; i < 2; i++) expect((await request.get(path, { headers: { "x-verify-signature": sign(MOCK_SECRET) } })).status()).toBe(200);
  const paidEvents = await q(`select 1 from payment_events where order_id = $1 and type in ('paid', 'late_paid')`, [o.order_id]);
  expect(paidEvents).toHaveLength(1);

  expect((await request.get(path)).status()).toBe(401);
  expect((await request.get(path, { headers: { "x-verify-signature": sign("wrong-secret") } })).status()).toBe(401);
  expect((await request.get(path, { headers: { "x-verify-signature": sign(MOCK_SECRET, t - 600) } })).status()).toBe(401);
  // Signed for another query: the amount was changed in transit.
  const tampered = path.replace(`amount=${o.amount_mnt}`, "amount=100");
  expect((await request.get(tampered, { headers: { "x-verify-signature": sign(MOCK_SECRET) } })).status()).toBe(401);
  // Correctly signed, but the invoice isn't this order's.
  const other = path.replace(`order=${o.order_id}`, `order=${o.order_id + 100000}`);
  expect((await request.get(other, { headers: { "x-verify-signature": sign(MOCK_SECRET, t, other) } })).status()).toBe(404);
});

test("without a callback, polling notices the payment; submitting twice reuses the order", async () => {
  test.skip(test.info().project.name !== "desktop", "one run is enough");
  await addToBag(VASE.slug);
  const orderId = await checkout();
  await page.goto("/checkout");
  expect(await checkout({ goto: false })).toBe(orderId); // same bag + same details → same order, no second hold

  await page.getByRole("button", { name: "Callback-гүй төлөх" }).click();
  await page.waitForURL((u) => u.pathname === "/checkout/success", { timeout: 20_000 });
  expect(await orderState(orderId)).toEqual({ order: "paid", payment: "paid" });
  const sources = await q<{ source: string }>(`select source from payment_events where order_id = $1 and type = 'paid'`, [orderId]);
  expect(sources.map((r) => r.source)).toEqual(["poll"]);
});

test("a different amount is not accepted as payment", async () => {
  test.skip(test.info().project.name !== "desktop", "one run is enough");
  await addToBag(VASE.slug);
  const orderId = await checkout();
  expect((await mockPay({ orderId, amount: 100 })).ok).toBe(true);
  expect(await orderState(orderId)).toEqual({ order: "pending", payment: "amount_mismatch" });
  const alerts = await q(`select 1 from admin_alerts where order_id = $1 and code = 'AMOUNT_MISMATCH'`, [orderId]);
  expect(alerts).toHaveLength(1);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Төлбөрийн дүн зөрүүтэй байна" })).toBeVisible(); // not shown as paid
  // The success page doesn't take the URL's word for it: an unpaid order goes back to the pay page.
  await page.goto(`/checkout/success?order=${orderId}`);
  await page.waitForURL((u) => u.pathname === `/checkout/pay/${orderId}`);
});

test("an expired hold gives the stock back; a late payment takes it again", async () => {
  test.skip(test.info().project.name !== "desktop", "one run is enough");
  await addToBag(VASE.slug);
  const orderId = await checkout(); // also releases the previous test's pending order
  const held = await stockOf(VASE.slug);
  const [{ qty }] = await q<{ qty: number }>(`select sum(qty)::int qty from order_items where order_id = $1`, [orderId]); // the unpaid vase from the last test is still in the bag
  await q(`update orders set hold_expires_at = now() - interval '1 minute' where id = $1`, [orderId]);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Захиалга цуцлагдсан" })).toBeVisible();
  await expect.poll(() => orderState(orderId)).toEqual({ order: "cancelled", payment: "open" }); // the invoice can still be paid
  expect(await stockOf(VASE.slug)).toBe(held + qty);

  await mockPay({ orderId });
  expect(await orderState(orderId)).toEqual({ order: "paid", payment: "paid" });
  expect(await stockOf(VASE.slug)).toBe(held);
});

test("a late payment for stock that's gone becomes paid_needs_refund", async () => {
  test.skip(test.info().project.name !== "desktop", "one run is enough");
  await addToBag(THROW.slug);
  const orderId = await checkout();
  await q(`update orders set hold_expires_at = now() - interval '1 minute' where id = $1`, [orderId]);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Захиалга цуцлагдсан" })).toBeVisible();
  await expect.poll(async () => (await orderState(orderId)).order).toBe("cancelled");

  const [{ variant_id, stock }] = await q<{ variant_id: number; stock: number }>(
    `select i.variant_id, v.stock from order_items i join product_variants v on v.id = i.variant_id where i.order_id = $1`,
    [orderId],
  );
  // "Sold to someone else meanwhile". While stock is 0 no page is rendered: a render would rebuild the cached catalog
  // with this fake 0 (stock edited behind the app's back never revalidates it). Only API routes run in this window.
  await q(`update product_variants set stock = 0 where id = $1`, [variant_id]);
  try {
    await mockPay({ orderId });
    expect(await orderState(orderId)).toEqual({ order: "cancelled", payment: "paid_needs_refund" });
    expect(await q(`select 1 from admin_alerts where order_id = $1 and code = 'PAID_NEEDS_REFUND'`, [orderId])).toHaveLength(1);
  } finally {
    await q(`update product_variants set stock = $2 where id = $1`, [variant_id, stock]);
  }
  await page.reload();
  await expect(page.getByRole("heading", { name: "Төлбөр орсон, гэхдээ бараа дууссан байна" })).toBeVisible();
});

test("status, cron and mock endpoints are guarded", async ({ request, playwright }, info) => {
  test.skip(info.project.name !== "desktop", "one run is enough");
  const [{ id }] = await q<{ id: number }>(`select id from orders where user_id = $1 order by id limit 1`, [userId]);
  const anon = await playwright.request.newContext({ baseURL: info.project.use.baseURL });
  expect((await anon.get(`/api/payments/${id}/status`)).status()).toBe(401);
  expect((await anon.post("/api/verify/mock/pay", { data: { orderId: id } })).status()).toBe(401);
  await anon.dispose();
  expect((await page.request.get(`/api/payments/${id}/status`)).status()).toBe(200);
  expect((await page.request.get(`/api/payments/999999999/status`)).status()).toBe(404);
  expect((await request.get("/api/cron/reconcile")).status()).toBe(401);
  expect((await request.get("/api/cron/reconcile", { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);
});

// --- helpers ---

async function addToBag(slug: string) {
  await page.goto(`/products/${slug}`);
  const add = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes(`/products/${slug}`));
  await page.getByRole("button", { name: /Сагсанд нэмэх/ }).click();
  await add;
}

/** Fills /checkout for a UB address and returns the order id from the pay page URL. */
async function checkout({ goto = true } = {}) {
  await q(`delete from ai_usage where visitor_id = $1`, [`user:${userId}`]); // tests start more checkouts than 5/min
  if (goto) await page.goto("/checkout");
  await page.getByLabel("Утас").fill("99112233");
  await page.getByLabel("Дүүрэг").selectOption("Сүхбаатар");
  await page.getByLabel("Хороо").fill("1-р хороо");
  await page.getByLabel("Дэлгэрэнгүй хаяг").fill("Энхтайвны өргөн чөлөө 1, 5 тоот");
  await page.getByRole("button", { name: "QPay-ээр төлөх" }).click();
  await page.waitForURL((u) => u.pathname.startsWith("/checkout/pay/"));
  return Number(new URL(page.url()).pathname.split("/").pop());
}

async function mockPay(data: { orderId: number; amount?: number; callback?: boolean }) {
  const res = await page.request.post("/api/verify/mock/pay", { data });
  return (await res.json()) as { ok: boolean; callbackStatus?: number };
}

async function orderState(orderId: number) {
  const [r] = await q<{ order: string; payment: string }>(
    `select o.status as order, p.status as payment from orders o join payments p on p.order_id = o.id where o.id = $1 order by p.id desc limit 1`,
    [orderId],
  );
  return r;
}

async function stockOf(slug: string) {
  const [r] = await q<{ stock: number }>(`select v.stock from product_variants v join products p on p.id = v.product_id where p.slug = $1 order by v.id limit 1`, [slug]);
  return r.stock;
}

async function bagCount() {
  const [r] = await q<{ n: number }>(`select count(*)::int n from cart_items i join carts c on c.id = i.cart_id where c.user_id = $1`, [userId]);
  return r.n;
}
