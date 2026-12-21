import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { orderNumber } from "@/lib/catalog";
import { QPAY_PLAN } from "@/lib/config";
import { qpaySplit } from "@/lib/order-flow";

// Finance export (docs/IMPLEMENTATION_PLAN.md §5.7): one row per QPay payment that brought money in, by the
// Ulaanbaatar day it was paid. Callers check the admin role. Amounts are whole ₮.

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** `from`/`to` as YYYY-MM-DD (inclusive, Ulaanbaatar days), defaulting to this month so far. At most 366 days. */
export function financeRange(from?: string | null, to?: string | null) {
  const ub = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ulaanbaatar" }).format(new Date());
  const f = from && DAY.test(from) ? from : `${ub.slice(0, 8)}01`;
  const t = to && DAY.test(to) ? to : ub;
  const days = (Date.parse(t) - Date.parse(f)) / 86_400_000;
  if (!Number.isFinite(days) || days < 0 || days > 366) return null;
  return { from: f, to: t };
}

export async function getFinanceRows(range: { from: string; to: string }) {
  const paidDay = sql<string>`to_char(${s.payments.paidAt} at time zone 'Asia/Ulaanbaatar', 'YYYY-MM-DD HH24:MI')`;
  const rows = await db
    .select({
      orderId: s.orders.id,
      orderStatus: s.orders.status,
      paidAt: paidDay,
      invoiceId: s.payments.invoiceId,
      paymentStatus: s.payments.status,
      amountMnt: s.payments.amountMnt,
      refundedMnt: s.orders.refundedMnt,
    })
    .from(s.payments)
    .innerJoin(s.orders, eq(s.orders.id, s.payments.orderId))
    .where(
      and(
        inArray(s.payments.status, ["paid", "paid_needs_refund"]),
        sql`(${s.payments.paidAt} at time zone 'Asia/Ulaanbaatar')::date between ${range.from}::date and ${range.to}::date`,
      ),
    )
    .orderBy(asc(s.payments.paidAt));
  if (!rows.length) return [];

  const ids = rows.map((r) => r.orderId);
  const [refunds, receipts] = await Promise.all([
    db.select({ orderId: s.refunds.orderId, ref: s.refunds.bankReference }).from(s.refunds).where(inArray(s.refunds.orderId, ids)).orderBy(asc(s.refunds.id)),
    db
      .select({ orderId: s.ebarimtReceipts.orderId, ddtd: s.ebarimtReceipts.ddtd, status: s.ebarimtReceipts.status })
      .from(s.ebarimtReceipts)
      .where(inArray(s.ebarimtReceipts.orderId, ids))
      .orderBy(asc(s.ebarimtReceipts.id)),
  ]);

  return rows.map((r) => {
    const split = qpaySplit(r.amountMnt, QPAY_PLAN);
    const receipt = receipts.filter((x) => x.orderId === r.orderId).at(-1); // the latest one is the one that counts
    return {
      order: orderNumber(r.orderId),
      paidAt: r.paidAt,
      orderStatus: r.orderStatus,
      paymentStatus: r.paymentStatus,
      invoiceId: r.invoiceId ?? "",
      amountMnt: r.amountMnt,
      feeMnt: split.feeMnt,
      netMnt: split.netMnt,
      rebateMnt: split.rebateMnt,
      refundedMnt: r.refundedMnt,
      bankReferences: refunds
        .filter((x) => x.orderId === r.orderId)
        .map((x) => x.ref)
        .join("; "),
      ddtd: receipt?.ddtd ?? "",
      ebarimtStatus: receipt?.status ?? "",
    };
  });
}
export type FinanceRow = Awaited<ReturnType<typeof getFinanceRows>>[number];

export function financeTotals(rows: FinanceRow[]) {
  const sum = (k: "amountMnt" | "feeMnt" | "netMnt" | "rebateMnt" | "refundedMnt") => rows.reduce((n, r) => n + r[k], 0);
  return { count: rows.length, amountMnt: sum("amountMnt"), feeMnt: sum("feeMnt"), netMnt: sum("netMnt"), rebateMnt: sum("rebateMnt"), refundedMnt: sum("refundedMnt") };
}

const HEADERS: [keyof FinanceRow, string][] = [
  ["order", "Захиалга"],
  ["paidAt", "Төлсөн (УБ цаг)"],
  ["orderStatus", "Захиалгын төлөв"],
  ["paymentStatus", "Төлбөрийн төлөв"],
  ["invoiceId", "QPay invoiceId"],
  ["amountMnt", "Төлсөн дүн"],
  ["feeMnt", `QPay шимтгэл (${QPAY_PLAN.feePct}%)`],
  ["netMnt", "Дансанд орох"],
  ["rebateMnt", `Verify урамшуулал (${QPAY_PLAN.verifyRebatePct}%)`],
  ["refundedMnt", "Буцаасан дүн"],
  ["bankReferences", "Буцаалтын гүйлгээ"],
  ["ddtd", "eBarimt ДДТД"],
  ["ebarimtStatus", "eBarimt төлөв"],
];

/** RFC 4180 field; text that a spreadsheet would run as a formula (= + - @, tab, CR) is prefixed with '. */
export function csvField(v: string | number) {
  if (typeof v === "number") return String(v);
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** UTF-8 with BOM, CRLF lines: Excel opens Cyrillic correctly. */
export function financeCsv(rows: FinanceRow[]) {
  const lines = [HEADERS.map(([, h]) => csvField(h)).join(","), ...rows.map((r) => HEADERS.map(([k]) => csvField(r[k])).join(","))];
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
