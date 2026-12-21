// Grants or removes the admin role for one existing account. Neon Auth's admin API needs an admin to call it,
// so the first admin is set here, in data only (no DDL; neon_auth's tables are never created or altered).
//   npm run db:set-role -- <email> admin     → admin
//   npm run db:set-role -- <email> user      → back to a shopper
// The email is not printed, so the output is safe to paste into a log or chat.
import { Pool } from "@neondatabase/serverless";

const [email, role] = process.argv.slice(2);
if (!email || !email.includes("@") || (role !== "admin" && role !== "user")) {
  console.error("Usage: npm run db:set-role -- <email> <admin|user>");
  process.exit(1);
}

const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL_UNPOOLED (or DATABASE_URL) is not set");
const pool = new Pool({ connectionString: url });

try {
  const { rowCount } = await pool.query(`update neon_auth."user" set role = $2, "updatedAt" = now() where lower(email) = lower($1)`, [email, role]);
  if (!rowCount) {
    console.error("No account with that email. Sign up on the site first, then run this again.");
    process.exitCode = 1;
  } else {
    console.log(`Role set to "${role}" for ${rowCount} account. Sign out and back in for it to take effect.`);
  }
} finally {
  await pool.end();
}
