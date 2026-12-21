import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/safe-next";

describe("safeNext", () => {
  it.each([
    ["/account", "/account"],
    ["/account/orders/12", "/account/orders/12"],
    ["/checkout?step=2#top", "/checkout?step=2#top"],
    ["/products?q=%D0%B0", "/products?q=%D0%B0"],
    ["/a/../cart", "/cart"],
  ])("keeps the internal path %s", (input, expected) => {
    expect(safeNext(input)).toBe(expected);
  });

  it.each([
    null,
    undefined,
    "",
    "account",
    "https://evil.example/x",
    "//evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    "javascript:alert(1)",
    "/api/auth/sign-out",
    "/" + "a".repeat(2048),
  ])("rejects %j", (input) => {
    expect(safeNext(input)).toBeNull();
  });
});
