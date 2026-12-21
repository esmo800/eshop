import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "@neondatabase/serverless";

// Phase 6: an admin takes a paid order forwards one step at a time, records a bank refund (with restock), sees it in
// finance (page + CSV) and clears an alert. VERIFY_MN_MODE=mock. Desktop only: the admin area is a desktop tool, and
// one run keeps stock counts simple. The throwaway account is promoted to admin by SQL and deleted afterwards.

test.describe.configure({ mode: "serial", timeout: 90_000 });
test.skip(({ isMobile }) => isMobile, "admin runs once, on desktop");

const email = `e2e-${randomUUID().slice(0, 8)}@example.com`;
const password = `E2e-${randomUUID()}`;
// Not used by any other spec (they run in parallel and count stock). 329,000₮, free UB delivery (≥ 200,000₮).
const ITEM = "terra-vase-trio";
const REF = `E2E-${randomUUID().slice(0, 8)}`;

const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL });
const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows as T[];

let page: Page;
let userId = "";
let orderId = 0;

test.beforeAll(async ({ browser }, info) => {
  if (info.project.name !== "desktop") return;
  page = await browser.newPage({ ...info.project.use, baseURL: info.project.use.baseURL });
  await page.goto("/auth/sign-up?next=/");
  await page.getByLabel("Овог нэр").fill("E2E Admin");
  await page.getByLabel("Имэйл").fill(email);
  await page.getByLabel("Нууц үг").fill(password);
  await page.getByRole("button", { name: "Бүртгүүлэх" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  [{ id: userId }] = await q<{ id: string }>(`select id from neon_auth."user" where email = $1`, [email]);
  await q(`update neon_auth."user" set role = 'admin' where id = $1`, [userId]);
  // A fresh session carries the new role.
  await page.context().clearCookies();
  await page.goto("/auth/sign-in?next=/admin");
  await page.getByLabel("Имэйл").fill(email);
  await page.getByLabel("Нууц үг").fill(password);
  await page.getByRole("button", { name: "Нэвтрэх", exact: true }).click();
  await page.waitForURL((u) => u.pathname === "/admin");
});

test.afterAll(async ({}, info) => {
  if (info.project.name !== "desktop") return;
  await page?.close();
  if (userId) {
    const ids = (await q<{ id: number }>(`select id from orders where user_id = $1`, [userId])).map((r) => r.id);
    if (ids.length) {
      // Give back what the orders still hold (minus what refunds already restocked).
      await q(
        `update product_variants v set stock = v.stock + x.qty
           from (select i.variant_id, sum(i.qty - i.restocked_qty)::int qty from order_items i join orders o on o.id = i.order_id
                 where o.id = any($1) and o.status <> 'cancelled' group by i.variant_id) x
          where v.id = x.variant_id`,
        [ids],
      );
      for (const t of ["payment_events", "admin_alerts", "refunds", "ebarimt_receipts", "payments"]) await q(`delete from ${t} where order_id = any($1)`, [ids]);
      await q(`delete from orders where id = any($1)`, [ids]);
    }
    await q(`delete from ai_usage where visitor_id = $1`, [`user:${userId}`]);
  }
  await q(`delete from neon_auth."user" where email = $1`, [email]);
  await pool.end();
});

test("a paid order moves forwards one step at a time", async () => {
  orderId = await buyItem();
  await page.goto(`/admin/orders/${orderId}`);
  await expect(page.getByRole("heading", { name: new RegExp(`ORD-${orderId}`) })).toBeVisible();

  // Only the current status and the next one are offered.
  await page.getByLabel("Төлөв").click();
  await expect(page.getByRole("option")).toHaveText(["Төлөгдсөн (одоогийн)", "→ Бэлтгэж буй"]);
  await page.getByRole("option", { name: "→ Бэлтгэж буй" }).click();
  await page.getByRole("button", { name: "Хадгалах" }).click();
  await expect.poll(() => statusOf(orderId)).toBe("processing");

  // Shipping needs a carrier.
  await page.reload();
  await page.getByLabel("Төлөв").click();
  await page.getByRole("option", { name: "→ Хүргэлтэд гарсан" }).click();
  await page.getByRole("button", { name: "Хадгалах" }).click();
  await expect(page.getByText("Хүргэлтэд гаргахын өмнө хүргэгчээ сонгоно уу.")).toBeVisible();
  expect(await statusOf(orderId)).toBe("processing");

  await page.getByLabel("Хүргэгч").click();
  await page.getByRole("option", { name: "Өөрийн жолооч" }).click();
  await page.getByLabel("Хяналтын дугаар эсвэл жолоочийн утас").fill("88112233");
  await page.getByRole("button", { name: "Хадгалах" }).click();
  await expect.poll(() => statusOf(orderId)).toBe("shipped");
  const [o] = await q<{ carrier: string; tracking_number: string }>(`select carrier, tracking_number from orders where id = $1`, [orderId]);
  expect(o).toEqual({ carrier: "Өөрийн жолооч", tracking_number: "88112233" });
});

test("a bank refund is recorded within what was paid, restocks once, and refuses a reused reference", async () => {
  const stockBefore = await stockOfItem();
  await page.goto(`/admin/orders/${orderId}`);
  await page.getByRole("button", { name: "Буцаалт" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Энэ товч мөнгө шилжүүлэхгүй.", { exact: false })).toBeVisible();

  await dialog.getByLabel("Буцаасан дүн").fill("400000"); // more than the 329,000₮ paid
  await expect(dialog.getByText("1₮-өөс 329,000₮ хүртэлх бүхэл дүн оруулна уу.")).toBeVisible();

  await dialog.getByLabel("Буцаасан дүн").fill("44000");
  await dialog.getByLabel("Банкны гүйлгээний дугаар").fill(REF);
  await dialog.getByLabel("Шалтгаан").fill("Хагарсан ирсэн");
  await dialog.getByRole("checkbox").first().click();
  await dialog.getByRole("button", { name: "44,000₮ буцаалт бүртгэх" }).click();
  await expect(dialog).toBeHidden();

  await expect.poll(() => statusOf(orderId)).toBe("partially_refunded");
  const [r] = await q<{ refunded_mnt: number; restocked: number }>(
    `select o.refunded_mnt, (select sum(restocked_qty)::int from order_items where order_id = o.id) restocked from orders o where o.id = $1`,
    [orderId],
  );
  expect(r).toEqual({ refunded_mnt: 44_000, restocked: 1 });
  expect(await stockOfItem()).toBe(stockBefore + 1);

  // The same bank reference can't be recorded twice; the vase can't be restocked twice.
  await page.reload();
  await page.getByRole("button", { name: "Буцаалт" }).click();
  await expect(dialog.getByRole("checkbox").first()).toBeDisabled();
  await dialog.getByLabel("Буцаасан дүн").fill("1000");
  await dialog.getByLabel("Банкны гүйлгээний дугаар").fill(REF);
  await dialog.getByLabel("Шалтгаан").fill("Давхар");
  await dialog.getByRole("button", { name: "1,000₮ буцаалт бүртгэх" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Буцаалт бүртгэгдсэнгүй: Энэ гүйлгээний дугаараар буцаалт аль хэдийн бүртгэгдсэн.");
  expect(await q(`select 1 from refunds where order_id = $1`, [orderId])).toHaveLength(1);

  // The rest: 285,000₮ → refunded; nothing left to refund after that.
  await dialog.getByLabel("Буцаасан дүн").fill("285000");
  await dialog.getByLabel("Банкны гүйлгээний дугаар").fill(`${REF}-2`);
  await dialog.getByRole("button", { name: "285,000₮ буцаалт бүртгэх" }).click();
  await expect.poll(() => statusOf(orderId)).toBe("refunded");
  await page.reload();
  await expect(page.getByRole("button", { name: "Буцаалт" })).toBeDisabled();
  // A refunded order can't be moved along any more.
  await expect(page.getByText("«Буцаагдсан» захиалгын хүргэлтийг өөрчлөхгүй.")).toBeVisible();
});

test("finance shows the payment and exports it as CSV", async () => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ulaanbaatar" }).format(new Date());
  await page.goto(`/admin/finance?from=${today}&to=${today}`);
  const row = page.getByRole("row").filter({ hasText: `ORD-${orderId}` });
  await expect(row).toContainText("329,000₮");
  await expect(row).toContainText("6,580₮"); // 2% QPay fee

  const res = await page.request.get(`/admin/finance/export?from=${today}&to=${today}`);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("text/csv");
  const csv = await res.text();
  expect(csv.charCodeAt(0)).toBe(0xfeff);
  const line = csv.split("\r\n").find((l) => l.startsWith(`ORD-${orderId},`))!;
  expect(line).toContain(",329000,6580,322420,1974,329000,");
  expect(line).toContain(REF);

  // Not for shoppers.
  const anon = await page.context().browser()!.newContext({ baseURL: test.info().project.use.baseURL });
  // Signed out: the proxy sends it to sign-in; no CSV either way.
  const out = await anon.request.get(`/admin/finance/export?from=${today}&to=${today}`, { maxRedirects: 0 });
  expect(out.status()).toBe(307);
  expect(out.headers()["location"]).toContain("/auth/sign-in");
  await anon.close();
});

test("an alert shows on the dashboard until it's resolved", async () => {
  await q(`insert into admin_alerts (code, message, order_id) values ('E2E_TEST', 'Туршилтын анхааруулга', $1)`, [orderId]);
  await page.goto("/admin");
  const alert = page.getByTestId("admin-alert").filter({ hasText: "E2E_TEST" });
  await expect(alert).toBeVisible();
  await alert.getByRole("button", { name: "Шийдсэн" }).click();
  await expect(alert).toBeHidden({ timeout: 15_000 });
  const [a] = await q<{ resolved: boolean }>(`select resolved_at is not null as resolved from admin_alerts where code = 'E2E_TEST' and order_id = $1`, [orderId]);
  expect(a.resolved).toBe(true);
});

// --- helpers ---

async function buyItem() {
  await page.goto(`/products/${ITEM}`);
  const add = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes(`/products/${ITEM}`));
  await page.getByRole("button", { name: /Сагсанд нэмэх/ }).click();
  await add;
  await page.goto("/checkout");
  await page.getByLabel("Утас").fill("99112233");
  await page.getByLabel("Дүүрэг").selectOption("Сүхбаатар");
  await page.getByLabel("Хороо").fill("1-р хороо");
  await page.getByLabel("Дэлгэрэнгүй хаяг").fill("Энхтайвны өргөн чөлөө 1");
  await page.getByRole("button", { name: "QPay-ээр төлөх" }).click();
  await page.waitForURL((u) => u.pathname.startsWith("/checkout/pay/"));
  const id = Number(new URL(page.url()).pathname.split("/").pop());
  await page.getByRole("button", { name: "Төлсөнд тооцох" }).click();
  await page.waitForURL((u) => u.pathname === "/checkout/success");
  return id;
}

async function statusOf(id: number) {
  const [r] = await q<{ status: string }>(`select status from orders where id = $1`, [id]);
  return r.status;
}

async function stockOfItem() {
  const [r] = await q<{ stock: number }>(`select v.stock from product_variants v join products p on p.id = v.product_id where p.slug = $1`, [ITEM]);
  return r.stock;
}
