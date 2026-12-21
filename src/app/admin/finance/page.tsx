import type { Metadata } from "next";
import { Suspense } from "react";
import { DownloadIcon } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/lib/auth/server";
import { QPAY_PLAN } from "@/lib/config";
import { cn, formatPrice } from "@/lib/utils";
import { financeRange, financeTotals, getFinanceRows } from "@/server/finance";

export const metadata: Metadata = { title: "Санхүү" };

export default function FinancePage({ searchParams }: PageProps<"/admin/finance">) {
  return (
    <>
      <PageHeader title="Санхүү" description={`QPay-ээр орсон төлбөр, шимтгэл (${QPAY_PLAN.feePct}%), буцаалт, eBarimt. Огноо нь Улаанбаатарын цагаар.`} />
      <div className="grid gap-6 p-8">
        <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
          <Report searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}

async function Report({ searchParams }: Pick<PageProps<"/admin/finance">, "searchParams">) {
  const [, sp] = await Promise.all([requireAdmin(), searchParams]);
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const range = financeRange(one(sp.from), one(sp.to)) ?? financeRange()!;
  const rows = await getFinanceRows(range);
  const t = financeTotals(rows);
  const tiles: [string, number][] = [
    ["Төлсөн нийт", t.amountMnt],
    ["QPay шимтгэл", t.feeMnt],
    ["Дансанд орох", t.netMnt],
    ["Буцаасан", t.refundedMnt],
    ["Verify урамшуулал", t.rebateMnt],
  ];
  const qs = new URLSearchParams(range).toString();

  return (
    <>
      <form className="flex flex-wrap items-end gap-3" method="get">
        <div className="grid gap-1.5">
          <Label htmlFor="from">Эхлэх</Label>
          <Input id="from" name="from" type="date" defaultValue={range.from} className="w-44" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="to">Дуусах</Label>
          <Input id="to" name="to" type="date" defaultValue={range.to} className="w-44" />
        </div>
        <Button type="submit" variant="outline">
          Харах
        </Button>
        <a href={`/admin/finance/export?${qs}`} className={cn(buttonVariants(), "ml-auto")} download>
          <DownloadIcon /> CSV татах
        </a>
      </form>

      <section className="grid gap-4 sm:grid-cols-3 xl:grid-cols-5">
        {tiles.map(([label, v]) => (
          <Card key={label}>
            <CardHeader>
              <CardDescription>{label}</CardDescription>
              <CardTitle className="font-heading text-2xl font-normal tabular-nums">{formatPrice(v)}</CardTitle>
            </CardHeader>
          </Card>
        ))}
      </section>

      <Card>
        <CardHeader>
          <CardTitle>{t.count} төлбөр</CardTitle>
          <CardDescription>
            {range.from} – {range.to}
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Захиалга</TableHead>
                <TableHead>Төлсөн</TableHead>
                <TableHead className="text-right">Дүн</TableHead>
                <TableHead className="text-right">Шимтгэл</TableHead>
                <TableHead className="text-right">Буцаасан</TableHead>
                <TableHead className="pr-4">eBarimt</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                    Энэ хугацаанд төлбөр алга.
                  </TableCell>
                </TableRow>
              )}
              {rows.map((r) => (
                <TableRow key={r.order + r.invoiceId}>
                  <TableCell className="pl-4 font-medium">{r.order}</TableCell>
                  <TableCell className="text-muted-foreground tabular-nums">{r.paidAt}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatPrice(r.amountMnt)}</TableCell>
                  <TableCell className="text-right text-muted-foreground tabular-nums">{formatPrice(r.feeMnt)}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.refundedMnt ? formatPrice(r.refundedMnt) : "—"}</TableCell>
                  <TableCell className="pr-4 font-mono text-xs">{r.ddtd ? r.ddtd.slice(-8) : r.ebarimtStatus || "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
