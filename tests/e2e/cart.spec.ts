import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "@neondatabase/serverless";

// Phase 4: a guest bag follows the shopper into their account. First sign-in claims it; a later sign-in merges it
// into the account's bag (same variant → quantities add up). Also: wishlist sign-in prompt, compare tray.
// One throwaway account per run, deleted afterwards along with its cart (cascade).

test.describe.configure({ mode: "serial" });

const email = `e2e-${randomUUID().slice(0, 8)}@example.com`;
const password = `E2e-${randomUUID()}`;
const VASE = { slug: "dune-stoneware-vase", name: "Дюн шавар ваар" };
const MUGS = { slug: "speckled-mug-set", name: "Цэгтэй аяга (2-ын багц)" };

test.afterAll(async () => {
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!url) return;
  const pool = new Pool({ connectionString: url });
  await pool.query(`delete from neon_auth."user" where email = $1`, [email]);
  await pool.end();
});

test("guest bag is claimed on first sign-up", async ({ page }) => {
  await addAsGuest(page, VASE);
  await page.goto("/auth/sign-up?next=/cart");
  await page.getByLabel("Овог нэр").fill("E2E Cart");
  await page.getByLabel("Имэйл").fill(email);
  await page.getByLabel("Нууц үг").fill(password);
  await page.getByRole("button", { name: "Бүртгүүлэх" }).click();
  await page.waitForURL((u) => u.pathname === "/cart");
  expect(await bagQuantities(page)).toEqual({ [VASE.name]: 1 });
});

test("a later guest bag merges into the account bag", async ({ page }) => {
  // Fresh browser context = signed out, with no cart cookie: build a new guest bag.
  await addAsGuest(page, VASE);
  await addAsGuest(page, MUGS);
  await page.goto("/auth/sign-in?next=/cart");
  await page.getByLabel("Имэйл").fill(email);
  await page.getByLabel("Нууц үг").fill(password);
  await page.getByRole("button", { name: "Нэвтрэх", exact: true }).click();
  await page.waitForURL((u) => u.pathname === "/cart");
  // The vase was already in the account bag: 1 + 1. The mugs are new.
  expect(await bagQuantities(page)).toEqual({ [VASE.name]: 2, [MUGS.name]: 1 });

  // The merge happened once: reloading doesn't add the guest lines again.
  await page.reload();
  expect(await bagQuantities(page)).toEqual({ [VASE.name]: 2, [MUGS.name]: 1 });
});

test("cart shows ₮ totals with VAT included", async ({ page }) => {
  await addAsGuest(page, VASE);
  await page.goto("/cart");
  await expect(page.getByText("Үүнд НӨАТ (10%)")).toBeVisible();
  // 139,000₮ + 5,000₮ UB standard delivery = 144,000₮; VAT inside = round(144,000 × 10/110) = 13,091₮.
  await expect(page.getByText("13,091₮")).toBeVisible();
  await expect(page.getByText("144,000₮").last()).toBeVisible();
});

test("wishlist asks a guest to sign in and comes back to the page", async ({ page }) => {
  await page.goto(`/products/${VASE.slug}`);
  await page.getByRole("button", { name: "Хадгалах" }).first().click();
  const link = page.getByRole("link", { name: "Нэвтрэх", exact: true }).last();
  await expect(link).toHaveAttribute("href", `/auth/sign-in?next=${encodeURIComponent(`/products/${VASE.slug}`)}`);
});

test("compare tray and page; a corrupt saved list doesn't break the page", async ({ page }) => {
  await page.goto("/products");
  await page.evaluate(() => localStorage.setItem("compare", "{not json"));
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  await page.evaluate((slugs) => localStorage.setItem("compare", JSON.stringify(slugs)), [VASE.slug, MUGS.slug]);
  await page.goto("/compare");
  await expect(page.getByText("Товч дүгнэлт")).toBeVisible();
  await expect(page.getByRole("main").getByText(VASE.name).first()).toBeVisible();
  await expect(page.getByRole("main").getByText(MUGS.name).first()).toBeVisible();
});

async function addAsGuest(page: Page, product: { slug: string }) {
  await page.goto(`/products/${product.slug}`);
  const add = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes(`/products/${product.slug}`));
  await page.getByRole("button", { name: /Сагсанд нэмэх/ }).click();
  await add; // the server action has stored the line
}

/** Product name → quantity, read from the full /cart page (server state after a reload). */
async function bagQuantities(page: Page) {
  const rows = page.getByRole("main").locator("ul > li").filter({ has: page.getByRole("button", { name: "Тоо нэмэх" }) });
  await expect(rows.first()).toBeVisible();
  const out: Record<string, number> = {};
  for (const row of await rows.all()) {
    const name = (await row.getByRole("link").nth(1).innerText()).trim();
    out[name] = Number(await row.locator("[aria-live]").innerText());
  }
  return out;
}
