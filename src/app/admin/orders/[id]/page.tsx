import { Suspense } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EbarimtCard, FulfillmentCard, RefundDialog, ResendConfirmationButton } from "@/components/admin/order-actions";
import { PageHeader } from "@/components/admin/page-header";
import { DetailSkeleton } from "@/components/admin/skeletons";
import { OrderStatusBadge } from "@/components/admin/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { activityOf, addressLines } from "@/lib/catalog";
import { SHIPPING } from "@/lib/config";
import { cn, formatDate, formatPrice } from "@/lib/utils";
import { requireAdmin } from "@/lib/auth/server";
import { ebarimtEnabled } from "@/server/ebarimt";
import { getAdminOrder, getAdminOrderLedger } from "@/server/orders";

export async function generateMetadata({ params }: PageProps<"/admin/orders/[id]">): Promise<Metadata> {
  return { title: `ORD-${(await params).id}` };
}

const time = new Intl.DateTimeFormat("mn-MN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Ulaanbaatar" });
const PAYMENT_STATUS: Record<string, string> = {
  creating: "Үүсгэж буй",
  open: "Төлбөр хүлээж буй",
  paid: "Төлөгдсөн",
  expired: "Хугацаа дууссан",
  amount_mismatch: "Дүн зөрүүтэй",
  create_failed: "Үүсгэж чадаагүй",
  paid_needs_refund: "Төлөгдсөн · буцаах шаардлагатай",
};

// params are URL data: read them inside Suspense so the admin shell stays instant on navigation.
export default async function OrderPage({ params }: PageProps<"/admin/orders/[id]">) {
  await requireAdmin();
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <OrderDetail params={params} />
    </Suspense>
  );
}

async function OrderDetail({ params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const [order, ledger] = await Promise.all([getAdminOrder(id), getAdminOrderLedger(id)]);
  if (!order || !ledger) notFound();
  const a = order.shippingAddress;

  const totals: [string, number][] = [
    ["Барааны дүн", order.subtotalMnt],
    ...(order.discountMnt ? [["Хөнгөлөлт", -order.discountMnt] as [string, number]] : []),
    ["Хүргэлт", order.shippingMnt],
    ["Үүнд НӨАТ", order.taxMnt],
  ];

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            {order.number} <OrderStatusBadge status={order.status} />
          </span>
        }
        description={`${formatDate(order.date)} · ${order.payment} · ${SHIPPING[ledger.shippingMethod as keyof typeof SHIPPING]?.label ?? ""}`}
        back={{ href: "/admin/orders", label: "Захиалгууд" }}
        actions={
          <>
            <ResendConfirmationButton order={order} />
            <RefundDialog order={order} ledger={ledger} />
          </>
        }
      />

      <div className="grid gap-6 p-8 xl:grid-cols-3">
        <div className="grid content-start gap-6 xl:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Бараа</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              {order.items.map((it) => (
                <div key={it.name + it.options} className="flex items-center gap-4">
                  <Image src={it.image} alt="" width={56} height={56} className="size-14 rounded-lg object-cover" />
                  <div className="min-w-0 flex-1">
                    <Link href={`/products/${it.slug}`} className="font-medium hover:underline">
                      {it.name}
                    </Link>
                    {it.options && <p className="text-xs text-muted-foreground">{it.options}</p>}
                  </div>
                  <span className="text-muted-foreground tabular-nums">
                    {formatPrice(it.unitPriceMnt)} × {it.qty}
                  </span>
                  <span className="w-20 text-right font-medium tabular-nums">{formatPrice(it.unitPriceMnt * it.qty)}</span>
                </div>
              ))}

              <Separator />

              <dl className="ml-auto grid w-full max-w-xs gap-1.5 text-sm">
                {totals.map(([label, cents]) => (
                  <div key={label} className="flex justify-between">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="tabular-nums">{cents === 0 && label === "Хүргэлт" ? "Үнэгүй" : formatPrice(cents)}</dd>
                  </div>
                ))}
                <div className="flex justify-between border-t pt-2 font-medium">
                  <dt>Нийт</dt>
                  <dd className="tabular-nums">{formatPrice(order.totalMnt)}</dd>
                </div>
                {order.refundedMnt > 0 && (
                  <>
                    <div className="flex justify-between text-destructive">
                      <dt>Буцаасан</dt>
                      <dd className="tabular-nums">−{formatPrice(order.refundedMnt)}</dd>
                    </div>
                    <div className="flex justify-between font-medium">
                      <dt>Цэвэр</dt>
                      <dd className="tabular-nums">{formatPrice(order.totalMnt - order.refundedMnt)}</dd>
                    </div>
                  </>
                )}
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Түүх</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="relative grid gap-5 before:absolute before:top-2 before:bottom-2 before:left-[5px] before:w-px before:bg-border">
                {activityOf(order).map((e, i) => (
                  <li key={i} className="relative grid grid-cols-[1fr_auto] gap-x-4 pl-6">
                    <span
                      className={cn(
                        "absolute top-1.5 left-0 size-[11px] rounded-full border-2 border-background ring-1 ring-foreground/20",
                        i === 0 ? "bg-caramel" : "bg-muted",
                      )}
                    />
                    <p className="font-medium">{e.title}</p>
                    <time className="text-xs text-muted-foreground tabular-nums">{time.format(new Date(e.at))}</time>
                    <p className="col-span-2 text-muted-foreground">
                      {e.text} <span className="text-xs">· {e.actor}</span>
                    </p>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>

        <div className="grid content-start gap-6 md:grid-cols-2 xl:grid-cols-1">
          <FulfillmentCard order={order} />

          <Card>
            <CardHeader>
              <CardTitle>Төлбөр ба буцаалт</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              {ledger.payments.length === 0 && <p className="text-muted-foreground">Төлбөрийн бүртгэл байхгүй.</p>}
              {ledger.payments.map((p) => (
                <div key={p.id} className="rounded-lg border p-3">
                  <div className="flex justify-between gap-2">
                    <span className={cn("font-medium", p.status === "paid_needs_refund" || p.status === "amount_mismatch" ? "text-destructive" : "")}>
                      QPay · {PAYMENT_STATUS[p.status] ?? p.status}
                    </span>
                    <span className="tabular-nums">{formatPrice(p.amountMnt)}</span>
                  </div>
                  {p.invoiceId && <p className="mt-1 font-mono text-xs break-all text-muted-foreground">{p.invoiceId}</p>}
                  {p.paidAt && <p className="text-xs text-muted-foreground">Төлсөн {time.format(p.paidAt)}</p>}
                  {p.error && <p className="text-xs text-muted-foreground">{p.error}</p>}
                </div>
              ))}
              {ledger.refunds.map((r) => (
                <div key={r.id} className="rounded-lg border border-dashed p-3">
                  <div className="flex justify-between gap-2">
                    <span className="font-medium">Буцаалт · банк</span>
                    <span className="tabular-nums text-destructive">−{formatPrice(r.amountMnt)}</span>
                  </div>
                  <p className="mt-1 font-mono text-xs text-muted-foreground">{r.bankReference}</p>
                  <p className="text-xs text-muted-foreground">
                    {r.reason} · {r.createdBy} · {time.format(r.createdAt)}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>

          <EbarimtCard order={order} ledger={ledger} enabled={ebarimtEnabled()} />

          <Card>
            <CardHeader>
              <CardTitle>Хэрэглэгч</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 text-sm">
              <div>
                <p className="font-medium">{order.customer.name}</p>
                <a href={`mailto:${order.customer.email}`} className="text-muted-foreground hover:text-foreground hover:underline">
                  {order.customer.email}
                </a>
              </div>
              <div>
                <p className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">Хүргэх хаяг</p>
                <address className="not-italic">
                  {order.customer.name}
                  <br />
                  {addressLines(a).map((line) => (
                    <span key={line} className="block">
                      {line}
                    </span>
                  ))}
                  {a.phone && <span className="block tabular-nums">{a.phone}</span>}
                </address>
              </div>
              <div>
                <p className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">Утас</p>
                <p className="tabular-nums">{ledger.phone}</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
