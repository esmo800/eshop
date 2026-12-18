import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";

// Secrets live in .env.local (gitignored). `.env` is still read if present.
for (const f of [".env.local", ".env"]) if (existsSync(f)) process.loadEnvFile(f);

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  // Migrations need the direct (unpooled) connection.
  dbCredentials: { url: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL! },
  // neon_auth belongs to Neon Auth: never create or alter it.
  schemaFilter: ["public"],
});
