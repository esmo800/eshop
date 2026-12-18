import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Neon Auth owns the neon_auth schema. Migrations may reference neon_auth."user" (foreign keys) but never create,
// alter or drop anything in it. drizzle-kit emits a CREATE TABLE for it on fresh generates: delete it by hand.
const dir = path.resolve(import.meta.dirname, "../../drizzle");
const files = readdirSync(dir).filter((f) => f.endsWith(".sql"));

describe("migrations", () => {
  it.each(files)("%s leaves the neon_auth schema alone", (file) => {
    const sqlText = readFileSync(path.join(dir, file), "utf8");
    // DDL whose target is in neon_auth (FKs that merely REFERENCE neon_auth."user" are fine).
    expect(sqlText).not.toMatch(/(CREATE|ALTER|DROP)\s+(TABLE|SCHEMA|VIEW|TYPE)(\s+IF\s+(NOT\s+)?EXISTS)?\s+"?neon_auth"?(\.|\s|;)/i);
    expect(sqlText).not.toMatch(/\bON\s+"?neon_auth"?\./i); // indexes / triggers on its tables
  });

  it("enables pg_trgm before the trigram index", () => {
    const all = files.sort().map((f) => readFileSync(path.join(dir, f), "utf8")).join("\n");
    expect(all.indexOf("pg_trgm")).toBeGreaterThan(-1);
    expect(all.indexOf("pg_trgm")).toBeLessThan(all.indexOf("gin_trgm_ops"));
  });
});
