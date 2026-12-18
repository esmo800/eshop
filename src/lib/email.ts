import "server-only";
import { Resend } from "resend";
import { OrderEmail, orderEmailSubject, type OrderEmailKind } from "@/emails/order-email";
import type { AdminOrder } from "@/lib/catalog";

const resend = new Resend(process.env.RESEND_API_KEY);

/** Emails the customer about their order. Resolves to an error message, or null once Resend accepts it. */
export async function sendOrderEmail(kind: OrderEmailKind, order: AdminOrder, refundMnt?: number): Promise<string | null> {
  const to = order.customer.email;
  // Seeded customers use the reserved example.com domain, which can never receive mail.
  if (to.endsWith("@example.com")) return `${to} is a sample address and can’t receive email.`;

  const { error } = await resend.emails.send({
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
  const lines = rows.map((r) => `${r.name} (${r.sku}): ${r.stock === 0 ? "sold out" : `${r.stock} left`}`);
  const { error } = await resend.emails.send({
    from: process.env.EMAIL_FROM!,
    to: process.env.ADMIN_ALERT_EMAIL!,
    subject: rows.length === 1 ? `Low stock: ${rows[0].name}` : `Low stock: ${rows.length} variants`,
    text: `These variants just reached their low-stock threshold:\n\n${lines.join("\n")}\n\nRestock: ${process.env.NEXT_PUBLIC_APP_URL}/admin/inventory`,
  });
  if (error) console.error("[email] low-stock alert failed:", error.message);
}
