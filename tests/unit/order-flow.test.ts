import { describe, expect, it } from "vitest";
import { ORDER_STATUSES } from "@/db/schema";
import { ADMIN_NEXT, canMoveTo, qpaySplit, receiptLines } from "@/lib/order-flow";
import { csvField, financeCsv, financeRange } from "@/server/finance";

describe("admin order transitions", () => {
  it("only steps forwards one at a time", () => {
    expect(canMoveTo("paid", "processing")).toBe(true);
    expect(canMoveTo("processing", "shipped")).toBe(true);
    expect(canMoveTo("shipped", "delivered")).toBe(true);
    expect(canMoveTo("paid", "shipped")).toBe(false); // skipping
    expect(canMoveTo("shipped", "paid")).toBe(false); // backwards
    expect(canMoveTo("delivered", "processing")).toBe(false);
  });

  it("never lets an admin mark something paid, cancelled or refunded", () => {
    for (const from of ORDER_STATUSES)
      for (const to of ["paid", "cancelled", "refunded", "partially_refunded"] as const) if (from !== to) expect(canMoveTo(from, to)).toBe(false);
    expect(ADMIN_NEXT.pending).toBeUndefined();
    expect(ADMIN_NEXT.cancelled).toBeUndefined();
  });

  it("allows saving carrier/tracking without a status change", () => {
    expect(canMoveTo("shipped", "shipped")).toBe(true);
  });
});

describe("eBarimt lines", () => {
  const items = [
    { name: "Дюн шавар ваар", options: null, qty: 1, unitPriceMnt: 139_000 },
    { name: "Ноолууран малгай", options: "Саарал", qty: 2, unitPriceMnt: 89_000 },
  ];

  it("lists the order lines plus delivery when they add up to the amount", () => {
    const lines = receiptLines(items, 5_000, 322_000, "x");
    expect(lines).toEqual([
      { name: "Дюн шавар ваар", qty: 1, unitPrice: 139_000 },
      { name: "Ноолууран малгай (Саарал)", qty: 2, unitPrice: 89_000 },
      { name: "Хүргэлт", qty: 1, unitPrice: 5_000 },
    ]);
  });

  it("uses one line for a reissue after a partial refund (lines must sum to the amount)", () => {
    expect(receiptLines(items, 5_000, 183_000, "Maison захиалга ORD-1")).toEqual([{ name: "Maison захиалга ORD-1", qty: 1, unitPrice: 183_000 }]);
  });

  it("leaves out free delivery", () => {
    expect(receiptLines(items.slice(0, 1), 0, 139_000, "x")).toHaveLength(1);
  });
});

describe("finance", () => {
  it("splits QPay 2%: fee, net, Verify rebate", () => {
    expect(qpaySplit(144_000, { feePct: 2, verifyRebatePct: 0.6 })).toEqual({ feeMnt: 2_880, netMnt: 141_120, rebateMnt: 864 });
  });

  it("validates the date range", () => {
    expect(financeRange("2026-12-01", "2026-12-21")).toEqual({ from: "2026-12-01", to: "2026-12-21" });
    expect(financeRange("2026-12-21", "2026-12-01")).toBeNull(); // reversed
    expect(financeRange("2025-01-01", "2026-12-21")).toBeNull(); // over 366 days
    expect(financeRange("bad", "worse")).not.toBeNull(); // falls back to this month
  });

  it("escapes CSV and defuses spreadsheet formulas", () => {
    expect(csvField('a,"b"')).toBe('"a,""b"""');
    expect(csvField("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvField("-1+2")).toBe("'-1+2");
    expect(csvField(-500)).toBe("-500");
  });

  it("writes UTF-8 BOM, a Mongolian header and CRLF lines", () => {
    const csv = financeCsv([]);
    expect(csv.startsWith("\uFEFFЗахиалга,")).toBe(true);
    expect(csv.endsWith("\r\n")).toBe(true);
  });
});
