import Image from "next/image";
import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import { ReviewDialog } from "@/components/account/account-forms";
import { addressLines, orderStatusLabel, type Address, type Order, type OrderStatus } from "@/lib/catalog";
import { cn, formatDate, formatPrice } from "@/lib/utils";

const DOT: Record<OrderStatus, string> = {
  pending: "bg-muted-foreground",
  paid: "bg-muted-foreground",
  processing: "bg-muted-foreground",
  shipped: "bg-caramel",
  delivered: "bg-emerald-600",
  cancelled: "bg-destructive",
  refunded: "bg-destructive",
  partially_refunded: "bg-amber-500",
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-0.5 text-xs font-medium whitespace-nowrap">
      <span className={cn("size-1.5 rounded-full", DOT[status])} />
      {orderStatusLabel[status]}
    </span>
  );
}

export function OrderCard({ order }: { order: Order }) {
  const count = order.items.reduce((n, i) => n + i.qty, 0);
  const unpaid = order.status === "pending"; // still inside its stock hold (getMyOrders hides expired ones)
  return (
    <Link
      href={unpaid ? `/checkout/pay/${order.id}` : `/account/orders/${order.id}`}
      className="group flex flex-col gap-4 rounded-2xl border bg-card p-4 transition-colors hover:border-foreground/25 sm:flex-row sm:items-center sm:p-5"
    >
      <div className="flex -space-x-3">
        {order.items.slice(0, 3).map((item) => (
          <span key={item.slug} className="relative size-16 overflow-hidden rounded-xl bg-muted ring-3 ring-card">
            <Image src={item.image} alt={item.name} fill sizes="64px" loading="eager" className="object-cover" />
          </span>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-medium">{order.number}</span>
          <OrderStatusBadge status={order.status} />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {formatDate(order.date)} · {count} {count === 1 ? "item" : "items"}
        </p>
      </div>
      <div className="flex items-center justify-between gap-4 sm:justify-end">
        <span className="font-medium tabular-nums">{formatPrice(order.totalMnt)}</span>
        <span className="flex items-center gap-1 text-sm text-muted-foreground group-hover:text-foreground">
          {unpaid ? "Төлбөр үргэлжлүүлэх" : "Дэлгэрэнгүй"}
          <ArrowRightIcon className="size-4 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}

export function OrderItems({ order, reviewable = false }: { order: Order; reviewable?: boolean }) {
  return (
    <ul className="divide-y">
      {order.items.map((item) => (
        <li key={item.name + item.options} className="flex gap-4 py-4 first:pt-0 last:pb-0">
          <Link href={`/products/${item.slug}`} className="relative size-20 shrink-0 overflow-hidden rounded-xl bg-muted">
            <Image src={item.image} alt={item.name} fill sizes="80px" loading="eager" className="object-cover" />
          </Link>
          <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:justify-between sm:gap-4">
            <div className="min-w-0">
              <Link href={`/products/${item.slug}`} className="font-medium hover:underline">
                {item.name}
              </Link>
              <p className="text-sm text-muted-foreground">
                {[item.options, `Qty ${item.qty}`].filter(Boolean).join(" · ")}
              </p>
              {reviewable && (
                <div className="mt-3">
                  <ReviewDialog product={item} />
                </div>
              )}
            </div>
            <span className="text-sm font-medium tabular-nums sm:text-base">
              {formatPrice(item.unitPriceMnt * item.qty)}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function OrderTotals({ order }: { order: Order }) {
  const rows: [string, string, string?][] = [
    ["Subtotal", formatPrice(order.subtotalMnt)],
    ...(order.discountMnt ? [["Discount", `−${formatPrice(order.discountMnt)}`, "text-emerald-700"] as [string, string, string]] : []),
    ["Shipping", order.shippingMnt ? formatPrice(order.shippingMnt) : "Free"],
    ["Tax", formatPrice(order.taxMnt)],
  ];
  return (
    <dl className="space-y-2 text-sm">
      {rows.map(([label, value, tone]) => (
        <div key={label} className="flex justify-between gap-4">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className={cn("tabular-nums", tone)}>{value}</dd>
        </div>
      ))}
      <div className="flex justify-between gap-4 border-t pt-3 text-base font-medium">
        <dt>Total</dt>
        <dd className="tabular-nums">{formatPrice(order.totalMnt)}</dd>
      </div>
      {order.refundedMnt > 0 && (
        <>
          <div className="flex justify-between gap-4 text-destructive">
            <dt>Refunded</dt>
            <dd className="tabular-nums">−{formatPrice(order.refundedMnt)}</dd>
          </div>
          <div className="flex justify-between gap-4 font-medium">
            <dt>Net paid</dt>
            <dd className="tabular-nums">{formatPrice(order.totalMnt - order.refundedMnt)}</dd>
          </div>
        </>
      )}
    </dl>
  );
}

export function AddressLines({ address }: { address: Address }) {
  return (
    <address className="text-sm leading-6 not-italic text-muted-foreground">
      {addressLines(address).map((line) => (
        <span key={line} className="block">
          {line}
        </span>
      ))}
      {address.phone && <span className="block tabular-nums">{address.phone}</span>}
    </address>
  );
}
