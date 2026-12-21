import "server-only";
import { Resend } from "resend";
import { OrderEmail, orderEmailSubject, type OrderEmailKind } from "@/emails/order-email";
import type { AdminOrder } from "@/lib/catalog";

// Built on first use: Resend throws without a key, and a missing key must not break checkout or the callback.
let client: Resend | undefined;
function resend() {
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  return (client ??= new Resend(key));
}
const NOT_CONFIGURED = "Email is not configured (RESEND_API_KEY is empty).";

/** Emails the customer about their order. Resolves to an error message, or null once Resend accepts it. */
export async function sendOrderEmail(kind: OrderEmailKind, order: AdminOrder, refundMnt?: number): Promise<string | null> {
  const to = order.customer.email;
  // Seeded customers use the reserved example.com domain, which can never receive mail.
  if (to.endsWith("@example.com")) return `${to} is a sample address and can’t receive email.`;

  const r = resend();
  if (!r) {
    console.warn(`[email] ${kind} for ${order.number} skipped: ${NOT_CONFIGURED}`);
    return NOT_CONFIGURED;
  }
  const { error } = await r.emails.send({
    from: process.env.EMAIL_FROM!,
    to,
    subject: orderEmailSubject(kind, order),
    react: OrderEmail({ kind, order, refundMnt, orderUrl: `${process.env.NEXT_PUBLIC_APP_URL}/account/orders/${order.id}` }),
  });
  if (error) console.error(`[email] ${kind} for ${order.number} failed:`, error.message);
  return error?.message ?? null;
}

export type LowStockRow = { name: string; sku: string; stock: number };

/** Tells the store admin which variants just dropped to their low-stock threshold. Internal, so plain text. */
export async function sendLowStockAlert(rows: LowStockRow[]) {
  const lines = rows.map((r) => `${r.name} (${r.sku}): ${r.stock === 0 ? "дууссан" : `${r.stock} үлдсэн`}`);
  await sendAdminEmail(
    rows.length === 1 ? `Нөөц багассан: ${rows[0].name}` : `Нөөц багассан: ${rows.length} хувилбар`,
    `Эдгээр хувилбарын нөөц доод хэмжээнд хүрлээ:\n\n${lines.join("\n")}\n\nНөөц нэмэх: ${process.env.NEXT_PUBLIC_APP_URL}/admin/inventory`,
  );
}

/** Plain-text email to ADMIN_ALERT_EMAIL (payment alerts, low stock). Resolves to an error message, or null. */
export async function sendAdminEmail(subject: string, text: string): Promise<string | null> {
  const r = resend();
  const to = process.env.ADMIN_ALERT_EMAIL;
  if (!r || !to) {
    console.warn(`[email] admin alert "${subject}" skipped: email is not configured.`);
    return NOT_CONFIGURED;
  }
  const { error } = await r.emails.send({ from: process.env.EMAIL_FROM!, to, subject: `[Maison] ${subject}`, text });
  if (error) console.error(`[email] admin alert "${subject}" failed:`, error.message);
  return error?.message ?? null;
}
