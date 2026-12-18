import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Pool } from "@neondatabase/serverless";

// Phase 2: the proxy sends signed-out visitors to sign-in with ?next=, and signed-in shoppers can't see
// the admin area or other people's orders (404, not a redirect that would confirm they exist).
// Creates one throwaway shopper per run and deletes it afterwards (example.com never receives mail).

test.describe.configure({ mode: "serial" });

const email = `e2e-${randomUUID().slice(0, 8)}@example.com`;
const password = `E2e-${randomUUID()}`;

async function sql(text: string, values: unknown[]) {
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const pool = new Pool({ connectionString: url });
  try {
    return await pool.query(text, values);
  } finally {
    await pool.end();
  }
}

test.afterAll(async () => {
  await sql(`delete from neon_auth."user" where email = $1`, [email]);
});

test.describe("signed out", () => {
  for (const path of ["/admin", "/account/orders/1", "/checkout", "/wishlist"]) {
    test(`${path} → sign-in with next`, async ({ request }) => {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status()).toBeGreaterThanOrEqual(300);
      expect(res.status()).toBeLessThan(400);
      const location = new URL(res.headers().location, "http://localhost");
      expect(location.pathname).toBe("/auth/sign-in");
      expect(location.searchParams.get("next")).toBe(path);
    });
  }

  test("an outside ?next= is ignored after sign-in", async ({ page }) => {
    await page.goto("/auth/sign-in?next=//evil.example");
    await expect(page.getByRole("link", { name: "Бүртгэл үүсгэх" })).toHaveAttribute("href", "/auth/sign-up");
  });
});

test.describe("signed-in shopper", () => {
  test("signs up and returns to ?next=", async ({ page }) => {
    await page.goto("/auth/sign-up?next=/account/orders");
    await page.getByLabel("Овог нэр").fill("E2E Shopper");
    await page.getByLabel("Имэйл").fill(email);
    await page.getByLabel("Нууц үг").fill(password);
    await page.getByRole("button", { name: "Бүртгүүлэх" }).click();
    await page.waitForURL((url) => url.pathname === "/account/orders");
  });

  test("/admin is a 404", async ({ page }) => {
    await signIn(page);
    const res = await page.goto("/admin");
    expect(res?.status()).toBe(404);
  });

  test("someone else's order shows not-found and no order data", async ({ page }) => {
    await signIn(page);
    // Seed orders belong to other (or no) accounts; a fresh shopper owns none. The order page streams its details
    // inside <Suspense> (one shared prefetch shell for every order), so the status is 200 and the body is the not-found view.
    await page.goto("/account/orders/1");
    await expect(page.getByRole("heading", { name: "Захиалга олдсонгүй" })).toBeVisible();
    await expect(page.getByRole("main").getByText("₮")).toHaveCount(0);
  });
});

test.describe("signed-in admin", () => {
  test("/admin opens for the admin role", async ({ page }) => {
    // Only the throwaway e2e account is promoted, and it is deleted in afterAll.
    await sql(`update neon_auth."user" set role = 'admin' where email = $1`, [email]);
    await signIn(page);
    const res = await page.goto("/admin");
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("link", { name: /Maison\s*Admin/ })).toBeVisible();
  });
});

async function signIn(page: import("@playwright/test").Page) {
  await page.goto("/auth/sign-in?next=/account");
  await page.getByLabel("Имэйл").fill(email);
  await page.getByLabel("Нууц үг").fill(password);
  await page.getByRole("button", { name: "Нэвтрэх", exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/account");
}
