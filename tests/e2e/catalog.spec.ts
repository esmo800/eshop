import { expect, test } from "@playwright/test";

// Phase 3: filters live in the URL, so a shared or reloaded link shows the same listing. Search handles Mongolian
// (prefix and typo matches). Uses the seed catalog (`npm run db:seed`).

test("filters are restored from the URL", async ({ page }) => {
  await page.goto("/products?category=knitwear&price=150000-500000&sort=price-asc");
  // The form reflects the URL…
  const desktopFilters = page.locator("aside");
  if (await desktopFilters.isVisible()) {
    await expect(desktopFilters.getByLabel(/Ноосон хувцас/)).toBeChecked();
    await expect(desktopFilters.getByLabel("150,000₮ – 500,000₮")).toBeChecked();
  }
  await expect(page.getByRole("combobox").filter({ hasText: "Үнэ: багаас их" }).or(page.locator("select"))).toHaveValue("price-asc");
  // …and so do the results: knitwear only, priced in range, cheapest first.
  const prices = await resultPrices(page);
  expect(prices.length).toBeGreaterThan(0);
  expect(prices.every((p) => p >= 150_000 && p < 500_000)).toBe(true);
  expect(prices).toEqual([...prices].sort((a, b) => a - b));

  // After a reload the same filters still apply (chips come from the URL, not client state).
  await page.reload();
  await expect(page.getByRole("link", { name: /Шүүлтүүр хасах: Ноосон хувцас/ })).toBeVisible();
  expect(await resultPrices(page)).toEqual(prices);
});

test("clicking a filter updates the URL", async ({ page, isMobile }) => {
  test.skip(isMobile, "the filter form is in a sheet on mobile; the URL logic is the same");
  await page.goto("/products");
  await page.locator("aside").getByLabel("Зөвхөн нөөцөд байгаа").check();
  await expect(page).toHaveURL(/inStock=1/);
  await page.locator("aside").getByLabel(/Гэрэлтүүлэг/).check();
  await expect(page).toHaveURL(/category=lighting/);
  await page.reload();
  await expect(page.locator("aside").getByLabel(/Гэрэлтүүлэг/)).toBeChecked();
  await expect(page.locator("aside").getByLabel("Зөвхөн нөөцөд байгаа")).toBeChecked();
});

test("a bad price value is ignored instead of emptying the list", async ({ page }) => {
  await page.goto("/products?price=abc");
  expect((await resultPrices(page)).length).toBeGreaterThan(0);
});

test.describe("search", () => {
  for (const [q, expected] of [
    ["ваар", "Дюн шавар ваар"], // whole word
    ["дэнл", "Хуниастай маалинган дэнлүү"], // prefix
    ["мэрино", "Мерино свитер"], // typo (trigram)
  ] as const) {
    test(`“${q}” finds ${expected}`, async ({ page }) => {
      await page.goto(`/products?q=${encodeURIComponent(q)}`);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(q);
      await expect(page.getByRole("main").getByRole("link", { name: expected }).first()).toBeVisible();
    });
  }

  test("tsquery syntax in the query doesn't error", async ({ page }) => {
    const res = await page.goto(`/products?q=${encodeURIComponent("ваар & !( :* |")}`);
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("main").getByRole("link", { name: "Дюн шавар ваар" }).first()).toBeVisible();
  });
});

test("product page has Mongolian metadata and Product JSON-LD in ₮", async ({ page }) => {
  await page.goto("/products/merino-crew-sweater");
  await expect(page).toHaveTitle(/Мерино свитер/);
  const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').first().textContent()) ?? "{}");
  expect(ld["@type"]).toBe("Product");
  expect(ld.offers.priceCurrency).toBe("MNT");
  expect(ld.offers.lowPrice).toBe(289_000);
});

test("sitemap and robots", async ({ request }) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/products/merino-crew-sweater");
  expect(sitemap).not.toContain("/admin");
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /admin");
});

/** Prices on the result cards, in ₮ (the first price on each card is the current one). */
async function resultPrices(page: import("@playwright/test").Page) {
  const grid = page.getByRole("main").locator("article");
  await expect(grid.first()).toBeVisible();
  const texts = await grid.allInnerTexts();
  return texts.map((t) => Number((t.match(/([\d,]+)₮/)?.[1] ?? "").replace(/,/g, "")));
}
