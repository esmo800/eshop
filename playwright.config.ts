import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// Tests read the database (setup/cleanup). .env.local wins over .env; values already in the environment win over both.
for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);

// E2E runs against `next dev` with VERIFY_MN_MODE=mock (set in .env.local / .env.test). Browsers are installed
// on first use with `npx playwright install chromium`.
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  // One dev server serves every spec and compiles routes on first hit: two workers and a 10 s expect keep runs stable.
  workers: process.env.CI ? 1 : 2,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: process.env.E2E_BASE_URL ? undefined : { command: "npm run dev", url: "http://localhost:3000", reuseExistingServer: true, timeout: 120_000 },
});
