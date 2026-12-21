import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, ArrowUpRightIcon, CheckIcon, LifeBuoyIcon } from "lucide-react";
import { AddressLines, OrderItems, OrderStatusBadge, OrderTotals } from "@/components/account/order";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { orderStatusLabel, type Order, type OrderStatus } from "@/lib/catalog";
import { getMyOrder } from "@/server/orders";
import { cn, formatDate } from "@/lib/utils";

export async function generateMetadata({ params }: PageProps<"/account/orders/[id]">): Promise<Metadata> {
  return { title: `Order ORD-${(await params).id}` };
}

const STEPS: OrderStatus[] = ["paid", "processing", "shipped", "delivered"];

const TRACKING: Record<string, (n: string) => string> = {
  UPS: (n) => `https://www.ups.com/track?tracknum=${n}`,
  USPS: (n) => `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}`,
};

function Timeline({ order }: { order: Order }) {
  // Happy path shows all four steps (upcoming ones hollow); refunds/cancellations show what actually happened.
  const rows = STEPS.includes(order.status)
    ? STEPS.map((status) => ({ status, event: order.events.find((e) => e.status === status) }))
    : order.events.map((event) => ({ status: event.status, event }));
  const trackUrl = order.carrier && order.trackingNumber ? TRACKING[order.carrier]?.(order.trackingNumber) : undefined;

  return (
    <ol className="space-y-0">
      {rows.map(({ status, event }, i) => {
        const bad = status === "refunded" || status === "cancelled";
        return (
          <li key={status} className="relative flex gap-4 pb-7 last:pb-0">
            {i < rows.length - 1 && (
              <span className={cn("absolute top-7 bottom-1 left-3 w-px", rows[i + 1].event ? "bg-foreground/70" : "bg-border")} />
            )}
            <span
              className={cn(
                "relative grid size-6 shrink-0 place-items-center rounded-full border",
                event ? "border-foreground bg-foreground text-background" : "bg-background",
                bad && "border-destructive bg-destructive",
              )}
            >
              {event && <CheckIcon className="size-3.5" strokeWidth={3} />}
            </span>
            <div className={cn("-mt-0.5 min-w-0", !event && "text-muted-foreground")}>
              <p className="font-medium">{orderStatusLabel[status]}</p>
              {event ? (
                <p className="text-sm text-muted-foreground">
                  {formatDate(event.at)}
                  {event.note && <> · {event.note}</>}
                </p>
              ) : (
                <p className="text-sm">Pending</p>
              )}
              {status === "shipped" && event && order.carrier && (
                <p className="mt-1 text-sm">
                  {order.carrier}{" "}
                  {trackUrl ? (
                    <a
                      href={trackUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 font-medium break-all underline underline-offset-4"
                    >
                      {order.trackingNumber}
                      <ArrowUpRightIcon className="size-3.5 shrink-0" />
                    </a>
                  ) : (
                    order.trackingNumber
                  )}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const card = "rounded-2xl border bg-card p-5 sm:p-6";
const cardTitle = "font-heading text-xl font-medium";

export default function OrderPage({ params }: PageProps<"/account/orders/[id]">) {
  return (
    <div className="space-y-4">
      <Link href="/account/orders" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" />
        All orders
      </Link>
      {/* params is URL data: read it inside Suspense so the route's prefetch shell is shared across orders. */}
      <Suspense fallback={<OrderSkeleton />}>
        <OrderDetails params={params} />
      </Suspense>
    </div>
  );
}

function OrderSkeleton() {
  return (
    <div className="space-y-8">
      <Skeleton className="h-10 w-48" />
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <Skeleton className="h-80 rounded-2xl" />
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    </div>
  );
}

async function OrderDetails({ params }: { params: PageProps<"/account/orders/[id]">["params"] }) {
  const order = await getMyOrder((await params).id);
  if (!order) notFound();

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-3xl font-medium tracking-tight md:text-4xl">{order.number}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Placed {formatDate(order.date)}</p>
        </div>
        <div className="flex items-center gap-3">
          <OrderStatusBadge status={order.status} />
          {order.status === "pending" && (
            <Link href={`/checkout/pay/${order.id}`} className={cn(buttonVariants({ size: "sm" }), "rounded-full")}>
              Төлбөр үргэлжлүүлэх
            </Link>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr] lg:items-start">
        <div className="space-y-6">
          <section className={card}>
            <h2 className={cardTitle}>Items</h2>
            <div className="mt-5">
              <OrderItems order={order} reviewable={order.status === "delivered"} />
            </div>
          </section>
          <section className={card}>
            <h2 className={cardTitle}>Summary</h2>
            <div className="mt-5">
              <OrderTotals order={order} />
            </div>
          </section>
        </div>

        <div className="space-y-6">
          <section className={card}>
            <h2 className={cardTitle}>Status</h2>
            <div className="mt-5">
              <Timeline order={order} />
            </div>
          </section>
          <section className={card}>
            <h2 className={cardTitle}>Shipping to</h2>
            <p className="mt-4 text-sm font-medium">{order.shippingAddress.name}</p>
            <AddressLines address={order.shippingAddress} />
          </section>
          <section className="rounded-2xl bg-secondary p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <LifeBuoyIcon className="size-4 text-caramel" />
              <h2 className="font-medium">Need help?</h2>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              Questions about this order, or want to start a return? Email{" "}
              <a href={`mailto:help@maison.example?subject=${order.number}`} className="font-medium text-foreground underline underline-offset-4">
                help@maison.example
              </a>{" "}
              and include {order.number}. Returns are free within 30 days of delivery.
            </p>
            <Link href="/legal/shipping-returns" className="mt-3 inline-block text-sm font-medium underline underline-offset-4">
              Shipping &amp; returns policy
            </Link>
          </section>
        </div>
      </div>
    </div>
  );
}
