import type { Metadata } from "next";
import Link from "next/link";
import { CheckIcon } from "lucide-react";
import { AddressLines, OrderItems, OrderTotals } from "@/components/account/order";
import { Eyebrow } from "@/components/shop/section-heading";
import { buttonVariants } from "@/components/ui/button";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/server";
import { confirmCheckout } from "@/server/checkout";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Захиалга баталгаажлаа", robots: { index: false } };

const NEXT_STEPS = [
  ["Бид савлана", "Таны захиалгыг ажлын нэг өдрийн дотор савлан бэлтгэнэ."],
  ["Хүргэлтэд гарна", "Хүргэлтэд гармагц жолоочийн утас эсвэл хяналтын дугаарыг имэйлээр илгээнэ."],
  ["Хүссэн үедээ хянах", "Захиалгын явцыг бүртгэлийн «Захиалгууд» хэсгээс харна уу."],
];

export default function CheckoutSuccessPage({ searchParams }: PageProps<"/checkout/success">) {
  return (
    <Suspense fallback={<Skeleton className="mx-auto mt-16 h-96 max-w-5xl rounded-2xl" />}>
      <Confirmation searchParams={searchParams} />
    </Suspense>
  );
}

async function Confirmation({ searchParams }: Pick<PageProps<"/checkout/success">, "searchParams">) {
  const [user, { order: orderParam }] = await Promise.all([requireUser(), searchParams]);
  const id = Number(orderParam);
  const order = Number.isSafeInteger(id) ? await confirmCheckout(id, user.id) : undefined;
  if (!order) redirect("/account/orders");
  // Only the server's own payment record makes an order paid; anything else goes back to the pay page.
  if (order.status === "pending" || order.status === "cancelled") redirect(`/checkout/pay/${order.id}`);
  return (
    <div className="mx-auto max-w-5xl px-4 pt-10 sm:px-6 md:pt-16">
      <div className="flex flex-col items-center text-center">
        <span className="grid size-14 place-items-center rounded-full bg-foreground text-background">
          <CheckIcon className="size-6" strokeWidth={2.5} />
        </span>
        <Eyebrow className="mt-6">Төлбөр баталгаажлаа</Eyebrow>
        <h1 className="mt-3 font-heading text-4xl font-medium tracking-tight md:text-5xl">Баярлалаа, {user.name.split(" ")[0]}.</h1>
        <p className="mt-3 max-w-md text-muted-foreground">
          <span className="font-medium text-foreground">{order.number}</span> дугаартай захиалга баталгаажлаа. Баримтыг{" "}
          <span className="font-medium text-foreground">{user.email}</span> хаяг руу илгээлээ.
        </p>
      </div>

      <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-[3fr_2fr] lg:items-start">
        <section className="rounded-2xl border bg-card p-5 sm:p-6">
          <h2 className="font-heading text-xl font-medium">Таны захиалга</h2>
          <div className="mt-5">
            <OrderItems order={order} />
          </div>
          <div className="mt-6 border-t pt-5">
            <OrderTotals order={order} />
          </div>
        </section>

        <div className="space-y-6">
          <section className="rounded-2xl border bg-card p-5 sm:p-6">
            <h2 className="font-heading text-xl font-medium">Хүргэх хаяг</h2>
            <p className="mt-4 text-sm font-medium">{order.shippingAddress.name}</p>
            <AddressLines address={order.shippingAddress} />
          </section>
          <section className="rounded-2xl bg-secondary p-5 sm:p-6">
            <h2 className="font-heading text-xl font-medium">Цаашид юу болох вэ</h2>
            <ol className="mt-5 space-y-4">
              {NEXT_STEPS.map(([title, body], i) => (
                <li key={title} className="flex gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-background text-xs font-medium">{i + 1}</span>
                  <span className="text-sm">
                    <span className="block font-medium">{title}</span>
                    <span className="text-muted-foreground">{body}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>

      <div className="mt-10 flex flex-col justify-center gap-3 sm:flex-row">
        <Link href={`/account/orders/${order.id}`} className={cn(buttonVariants(), "h-12 rounded-full px-7")}>
          Захиалга харах
        </Link>
        <Link href="/products" className={cn(buttonVariants({ variant: "outline" }), "h-12 rounded-full px-7")}>
          Дэлгүүр үргэлжлүүлэх
        </Link>
      </div>
    </div>
  );
}
