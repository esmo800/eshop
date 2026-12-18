// Prints an md5 per app table and one overall hash. Used to prove the seed is deterministic:
//   npm run db:seed -- --reset && npm run db:hash   (twice, same day → identical output)
import { Pool } from "@neondatabase/serverless";

const TABLES = [
  "categories", "products", "product_variants", "product_media", "carts", "cart_items", "wishlist_items", "orders", "order_items",
  "order_events", "reviews", "ai_usage", "payments", "payment_events", "refunds", "ebarimt_receipts", "admin_alerts",
];

const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL_UNPOOLED (or DATABASE_URL) is not set");
const pool = new Pool({ connectionString: url });

try {
  const parts: string[] = [];
  for (const t of TABLES) {
    const { rows } = await pool.query(`select count(*)::int as n, md5(coalesce(string_agg(x::text, '|' order by x::text), '')) as h from "${t}" x`);
    parts.push(rows[0].h);
    console.log(`${t.padEnd(18)} ${String(rows[0].n).padStart(5)}  ${rows[0].h}`);
  }
  const { rows } = await pool.query(`select md5($1) as h`, [parts.join("")]);
  console.log(`ALL                       ${rows[0].h}`);
} finally {
  await pool.end();
}
