import path from "node:path";
import { defineConfig } from "vitest/config";

// Unit tests run without env. Integration tests (tests/integration) need a Neon *test branch* in .env.test
// (DATABASE_URL) and always use VERIFY_MN_MODE=mock — never point them at production data.
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      // `server-only` throws outside a React Server bundle; tests import server modules directly.
      "server-only": path.resolve(import.meta.dirname, "tests/stubs/server-only.ts"),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    environment: "node",
  },
});
