import "server-only";
import { and, eq, gt, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { sendAdminEmail } from "@/lib/email";

// Admin alerts (dashboard list + email). Codes are stable English identifiers; messages are Mongolian for the admin.

/** Dashboard alert, plus an email unless the same code was emailed in the last hour. */
export async function raiseAlert(code: string, message: string, orderId?: number) {
  const [recent] = await db
    .select({ id: s.adminAlerts.id })
    .from(s.adminAlerts)
    .where(and(eq(s.adminAlerts.code, code), isNotNull(s.adminAlerts.emailedAt), gt(s.adminAlerts.createdAt, sql`now() - interval '1 hour'`)))
    .limit(1);
  const [alert] = await db.insert(s.adminAlerts).values({ code, message, orderId }).returning({ id: s.adminAlerts.id });
  console.warn(`[alert] ${code}${orderId ? ` order=${orderId}` : ""}`);
  if (recent) return;
  const error = await sendAdminEmail(`Анхааруулга: ${code}`, `${message}\n\n${process.env.NEXT_PUBLIC_APP_URL}/admin`);
  if (!error) await db.update(s.adminAlerts).set({ emailedAt: new Date() }).where(eq(s.adminAlerts.id, alert.id));
}
