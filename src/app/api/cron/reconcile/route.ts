import { timingSafeEqual } from "node:crypto";
import { reconcile } from "@/server/payments";

// Vercel Cron (vercel.json, every 2 minutes). Vercel sends "Authorization: Bearer <CRON_SECRET>"; anything else is a 401.
export const maxDuration = 60;

function authorized(header: string | null) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  const given = Buffer.from(header);
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(request: Request) {
  if (!authorized(request.headers.get("authorization"))) return Response.json({ error: "unauthorized" }, { status: 401 });
  const stats = await reconcile();
  console.info(`[cron] reconcile ${JSON.stringify(stats)}`);
  return Response.json(stats);
}
