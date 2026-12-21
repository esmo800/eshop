"use client";

import { useTransition } from "react";
import Link from "next/link";
import { BellRingIcon, CheckIcon, HandCoinsIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate, formatPrice } from "@/lib/utils";
import { resolveAlert } from "@/server/admin";

type Alert = { id: number; code: string; message: string; orderId: number | null; createdAt: string };
type Owed = { orderId: number; number: string; owedMnt: number; paidAt: string | null };

/** Top of the dashboard: money owed back to shoppers, then open alerts (Verify.MN balance/settings, eBarimt, mismatches). */
export function AlertsPanel({ alerts, needsRefund }: { alerts: Alert[]; needsRefund: Owed[] }) {
  const [pending, start] = useTransition();
  if (!alerts.length && !needsRefund.length) return null;

  return (
    <section className="grid gap-6 lg:grid-cols-2">
      {needsRefund.length > 0 && (
        <Card className="border-destructive/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <HandCoinsIcon className="size-4 text-destructive" /> Буцааж өгөх төлбөр
            </CardTitle>
            <CardDescription>Хожуу орж ирсэн, бараа нь дууссан төлбөрүүд. Банкаар буцаагаад захиалгын хуудаснаас бүртгэнэ үү.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2">
            {needsRefund.map((r) => (
              <Link key={r.orderId} href={`/admin/orders/${r.orderId}`} className="flex items-center justify-between rounded-lg border p-3 text-sm hover:bg-muted">
                <span className="font-medium">{r.number}</span>
                <span className="text-muted-foreground">{r.paidAt ? formatDate(r.paidAt) : ""}</span>
                <span className="font-medium text-destructive tabular-nums">{formatPrice(r.owedMnt)}</span>
              </Link>
            ))}
          </CardContent>
        </Card>
      )}
      {alerts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BellRingIcon className="size-4 text-caramel" /> Анхааруулга
            </CardTitle>
            <CardDescription>Шийдсэний дараа «Шийдсэн» дарна уу.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2">
            {alerts.map((a) => (
              <div key={a.id} className="grid gap-1 rounded-lg border p-3 text-sm" data-testid="admin-alert">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-medium">{a.code}</span>
                  <span className="text-xs text-muted-foreground">{formatDate(a.createdAt)}</span>
                </div>
                <p>{a.message}</p>
                <div className="flex items-center justify-between">
                  {a.orderId ? (
                    <Link href={`/admin/orders/${a.orderId}`} className="text-xs underline-offset-2 hover:underline">
                      Захиалга харах
                    </Link>
                  ) : (
                    <span />
                  )}
                  <Button size="xs" variant="ghost" disabled={pending} onClick={() => start(() => resolveAlert(a.id))}>
                    <CheckIcon /> Шийдсэн
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </section>
  );
}
