import { describe, expect, it } from "vitest";
import { mockPaymentsAllowed } from "@/lib/verifymn/mode";

const env = (v: Record<string, string>) => v as unknown as NodeJS.ProcessEnv;

describe("mockPaymentsAllowed", () => {
  it("allows mock in development", () => {
    expect(mockPaymentsAllowed(env({ NODE_ENV: "development" }))).toBe(true);
  });

  it("never allows it on a production deploy, even with the override", () => {
    expect(mockPaymentsAllowed(env({ NODE_ENV: "production", VERCEL_ENV: "production", ALLOW_MOCK_PAYMENTS: "true" }))).toBe(false);
    expect(mockPaymentsAllowed(env({ NODE_ENV: "production", CONTEXT: "production", ALLOW_MOCK_PAYMENTS: "true" }))).toBe(false);
  });

  it("refuses other production builds unless explicitly allowed", () => {
    expect(mockPaymentsAllowed(env({ NODE_ENV: "production" }))).toBe(false); // e.g. a host we didn't plan for
    expect(mockPaymentsAllowed(env({ NODE_ENV: "production", VERCEL_ENV: "preview" }))).toBe(false);
    expect(mockPaymentsAllowed(env({ NODE_ENV: "production", VERCEL_ENV: "preview", ALLOW_MOCK_PAYMENTS: "true" }))).toBe(true);
  });
});
