import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { and, desc, eq } from "drizzle-orm";
import { CircleAlertIcon } from "lucide-react";
import { PayPanel, ReleaseExpiredHold } from "@/components/shop/pay-panel";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { db } from "@/db";
import * as s from "@/db/schema";
import { requireUser } from "@/lib/auth/server";
import { orderNumber } from "@/lib/catalog";
import { cn, formatPrice } from "@/lib/utils";
import { verifyMode } from "@/lib/verifymn/client";

export const metadata: Metadata = { title: "Төлбөр төлөх", robots: { index: false } };

export default function PayPage({ params }: PageProps<"/checkout/pay/[orderId]">) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:py-16">
      <Suspense fallback={<Skeleton className="h-[32rem] rounded-2xl" />}>
        <Pay params={params} />
      </Suspense>
    </div>
  );
}

async function Pay({ params }: Pick<PageProps<"/checkout/pay/[orderId]">, "params">) {
  const [user, { orderId }] = await Promise.all([requireUser(), params]);
  const id = Number(orderId);
  if (!Number.isSafeInteger(id)) notFound();

  const [row] = await db
    .select({ order: s.orders, payment: s.payments })
    .from(s.orders)
    .leftJoin(s.payments, eq(s.payments.orderId, s.orders.id))
    .where(and(eq(s.orders.id, id), eq(s.orders.userId, user.id)))
    .orderBy(desc(s.payments.id))
    .limit(1);
  if (!row) notFound();
  const { order, payment } = row;

  if (payment?.status === "paid_needs_refund")
    return (
      <Notice title="Төлбөр орсон, гэхдээ бараа дууссан байна">
        Таны төлбөр захиалгын хугацаа дууссаны дараа орж ирсэн бөгөөд энэ хооронд бараа зарагдсан байна. Төлсөн {formatPrice(payment.amountMnt)}-ийг бид
        бүрэн буцаан олгоно. Бидний ажилтан тантай удахгүй холбогдож, буцаалтын дансны мэдээллийг авна.
      </Notice>
    );
  if (payment?.status === "amount_mismatch")
    return (
      <Notice title="Төлбөрийн дүн зөрүүтэй байна">
        QPay-ээр орж ирсэн дүн захиалгын дүнтэй ({formatPrice(payment.amountMnt)}) таарахгүй байгаа тул захиалгыг төлөгдсөнд тооцоогүй. Бидний ажилтан шалгаад
        тантай холбогдоно.
      </Notice>
    );
  if (order.status !== "pending" && order.status !== "cancelled") redirect(`/checkout/success?order=${order.id}`);
  // Rendering can't revalidate the catalog cache, so an expired hold is released by the status route (a Route
  // Handler) right after this renders, rather than waiting for the cron.
  const expired = order.status === "pending" && !!order.holdExpiresAt && order.holdExpiresAt < new Date();
  if (order.status === "cancelled" || expired)
    return (
      <Notice title="Захиалга цуцлагдсан">
        {expired && <ReleaseExpiredHold orderId={order.id} />}
        Энэ захиалгын төлбөр төлөгдөөгүй тул хадгалсан бараа нөөцөд буцсан. Таны сагс хэвээр байгаа тул дахин захиалж болно.
      </Notice>
    );

  return (
    <PayPanel
      orderId={order.id}
      number={orderNumber(order.id)}
      totalMnt={order.totalMnt}
      holdExpiresAt={order.holdExpiresAt?.toISOString() ?? null}
      mock={verifyMode() === "mock"}
      payment={
        payment && {
          status: payment.status,
          qrImage: payment.qrImage,
          qrText: payment.qrText,
          urls: payment.urls,
        }
      }
    />
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center">
      <span className="grid size-14 place-items-center rounded-full bg-secondary">
        <CircleAlertIcon className="size-6 text-caramel" />
      </span>
      <h1 className="mt-6 font-heading text-3xl tracking-tight md:text-4xl">{title}</h1>
      <p className="mt-3 max-w-md text-muted-foreground">{children}</p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Link href="/cart" className={cn(buttonVariants(), "h-12 rounded-full px-7")}>
          Сагс руу буцах
        </Link>
        <Link href="/account/orders" className={cn(buttonVariants({ variant: "outline" }), "h-12 rounded-full px-7")}>
          Миний захиалгууд
        </Link>
      </div>
    </div>
  );
}
