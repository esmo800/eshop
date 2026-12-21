import { describe, expect, it } from "vitest";
import { searchTerms } from "@/lib/catalog";

describe("searchTerms", () => {
  it("keeps Cyrillic words, lowercased", () => {
    expect(searchTerms("Шавар ВААР")).toEqual(["шавар", "ваар"]);
    expect(searchTerms("Өнгө Үзэх")).toEqual(["өнгө", "үзэх"]);
  });

  it("drops tsquery syntax so input can't break the query", () => {
    expect(searchTerms("ваар & !(дэнлүү) | :* <-> '")).toEqual(["ваар", "дэнлүү"]);
    expect(searchTerms("  ")).toEqual([]);
  });

  it("keeps digits and caps the word count", () => {
    expect(searchTerms("3 ваар")).toEqual(["3", "ваар"]);
    expect(searchTerms("a b c d e f g h i j")).toHaveLength(8);
  });
});
