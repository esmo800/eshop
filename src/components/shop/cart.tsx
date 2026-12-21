"use client";

import { useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2Icon, LockIcon, MinusIcon, PlusIcon, RotateCcwIcon, ShoppingBagIcon, TruckIcon, XIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { FREE_SHIPPING_MNT, STANDARD_SHIPPING_MNT } from "@/lib/catalog";
import { cn, formatPrice } from "@/lib/utils";
import { vatIncluded } from "@/lib/config";
import { startCheckout } from "@/server/cart";
import { useCartDetails, useStore } from "./store";

type Line = ReturnType<typeof useCartDetails>["lines"][number];

export function FreeShippingMeter({ subtotalMnt }: { subtotalMnt: number }) {
  const left = FREE_SHIPPING_MNT - subtotalMnt;
  return (
    <div className="space-y-2 text-sm">
      <p className="flex items-center gap-2">
        <TruckIcon className="size-4 text-caramel" />
        {left > 0 ? (
          <span>
            Дахиад <strong className="font-semibold">{formatPrice(left)}</strong>-ийн бараа авбал УБ-д хүргэлт үнэгүй
          </span>
        ) : (
          <span>УБ-д стандарт хүргэлт үнэгүй боллоо</span>
        )}
      </p>
      <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
        <div className="h-full rounded-full bg-caramel transition-all" style={{ width: `${Math.min(100, (subtotalMnt / FREE_SHIPPING_MNT) * 100)}%` }} />
      </div>
    </div>
  );
}

export function CartLineItem({ line, onNavigate, large }: { line: Line; onNavigate?: () => void; large?: boolean }) {
  const { setQty, removeLine } = useStore();
  const { product } = line;
  const image = product.colors?.find((c) => c.name === line.color)?.image ?? product.image;
  const options = [line.color, line.size && `Хэмжээ ${line.size}`].filter(Boolean).join(" · ");
  const href = `/products/${product.slug}`;

  return (
    <li className="flex gap-4 py-5">
      <Link href={href} onClick={onNavigate} className={cn("relative shrink-0 overflow-hidden rounded-lg bg-muted", large ? "h-32 w-26 sm:h-36 sm:w-29" : "h-24 w-19")}>
        <Image src={image} alt={product.name} fill sizes="120px" loading="eager" className="object-cover" />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link href={href} onClick={onNavigate} className={cn("font-medium hover:underline", large && "font-heading text-lg")}>
              {product.name}
            </Link>
            {options && <p className="mt-0.5 text-xs text-muted-foreground">{options}</p>}
            {large && <p className="mt-1 text-sm text-muted-foreground">Нэгж үнэ {formatPrice(line.unitPriceMnt)}</p>}
          </div>
          <Button variant="ghost" size="icon-sm" aria-label={`${product.name}-г хасах`} onClick={() => removeLine(line.key)} className="-mt-1 -mr-1 text-muted-foreground">
            <XIcon />
          </Button>
        </div>
        <div className="mt-auto flex items-center justify-between pt-3">
          <div className="flex h-8 items-center rounded-full border">
            <Button variant="ghost" size="icon-sm" className="rounded-full" aria-label="Тоо хасах" disabled={line.qty <= 1} onClick={() => setQty(line.key, line.qty - 1)}>
              <MinusIcon />
            </Button>
            <span className="w-7 text-center text-sm tabular-nums" aria-live="polite">
              {line.qty}
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              className="rounded-full"
              aria-label="Тоо нэмэх"
              disabled={line.qty >= product.stock}
              onClick={() => setQty(line.key, line.qty + 1)}
            >
              <PlusIcon />
            </Button>
          </div>
          <p className="font-medium tabular-nums">{formatPrice(line.lineTotalMnt)}</p>
        </div>
        {/* A merged guest cart (or a sale elsewhere) can leave a line above stock; checkout rechecks it. */}
        {line.qty > product.stock && (
          <p role="alert" className="mt-2 text-xs text-destructive">
            {product.stock === 0 ? "Энэ бараа дууссан. Сагснаас хасна уу." : `Нөөцөд ердөө ${product.stock} ширхэг байна. Тоогоо багасгана уу.`}
          </p>
        )}
      </div>
    </li>
  );
}

function CheckoutButton({ className, children }: { className?: string; children: React.ReactNode }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const checkout = () =>
    start(async () => {
      const res = await startCheckout().catch(() => ({ error: "Алдаа гарлаа. Дахин оролдоно уу." }));
      if ("url" in res) return location.assign(res.url); // stays pending until the pay page loads
      if ("signIn" in res) {
        toast("Худалдан авахын тулд нэвтэрнэ үү", { description: "Таны сагс хадгалагдсан, нэвтэрсний дараа хэвээр үлдэнэ." });
        return router.push("/auth/sign-in?next=/cart");
      }
      toast.error("Захиалга эхлүүлж чадсангүй", { description: res.error });
    });
  return (
    <Button size="lg" className={className} disabled={pending} onClick={checkout}>
      {pending && <Loader2Icon className="animate-spin" />}
      {children}
    </Button>
  );
}

export function EmptyBag({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      <span className="grid size-16 place-items-center rounded-full bg-secondary">
        <ShoppingBagIcon className="size-6" />
      </span>
      <p className="mt-5 font-heading text-2xl">Таны сагс хоосон байна</p>
      <p className="mt-2 max-w-xs text-sm text-muted-foreground">Гэр орондоо тохирох шилмэл эд зүйлс таныг хүлээж байна. Жижиг зүйлээс эхлээрэй.</p>
      <Link href="/products" onClick={onNavigate} className={cn(buttonVariants({ size: "lg" }), "mt-6 h-11 rounded-full px-6")}>
        Дэлгүүр үзэх
      </Link>
    </div>
  );
}

/** Slide-over bag, opened from the header or after add-to-cart. */
export function CartSheet() {
  const { cartOpen, setCartOpen } = useStore();
  const { lines, subtotalMnt, count } = useCartDetails();
  const close = () => setCartOpen(false);

  return (
    <Sheet open={cartOpen} onOpenChange={setCartOpen}>
      <SheetContent className="w-full gap-0 sm:max-w-md">
        <SheetHeader className="border-b px-6 py-5">
          <SheetTitle className="font-heading text-2xl font-normal">Таны сагс {count > 0 && <span className="text-muted-foreground">({count})</span>}</SheetTitle>
          <SheetDescription className="sr-only">Сагсанд байгаа бараа</SheetDescription>
        </SheetHeader>

        {lines.length === 0 ? (
          <EmptyBag onNavigate={close} />
        ) : (
          <>
            <div className="border-b px-6 py-4">
              <FreeShippingMeter subtotalMnt={subtotalMnt} />
            </div>
            <ul className="flex-1 divide-y overflow-y-auto px-6">
              {lines.map((line) => (
                <CartLineItem key={line.key} line={line} onNavigate={close} />
              ))}
            </ul>
            <SheetFooter className="gap-3 border-t bg-muted/40 px-6 py-5">
              <div className="flex items-baseline justify-between">
                <span>Барааны дүн</span>
                <span className="text-lg font-semibold tabular-nums">{formatPrice(subtotalMnt)}</span>
              </div>
              <p className="text-xs text-muted-foreground">Үнэд НӨАТ багтсан. Хүргэлтийн үнийг хаягаар тооцно.</p>
              <CheckoutButton className="h-12 rounded-full">Захиалах</CheckoutButton>
              <Link href="/cart" onClick={close} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12 rounded-full")}>
                Сагс харах
              </Link>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Full-page bag at /cart. */
export function CartView() {
  const { lines, subtotalMnt, count } = useCartDetails();
  const { ready } = useStore();
  if (!ready) return <Skeleton className="h-80 rounded-2xl" />;
  if (lines.length === 0) return <EmptyBag />;

  const shippingMnt = subtotalMnt >= FREE_SHIPPING_MNT ? 0 : STANDARD_SHIPPING_MNT;
  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_24rem] lg:gap-16">
      <div>
        <div className="rounded-xl border bg-card p-5">
          <FreeShippingMeter subtotalMnt={subtotalMnt} />
        </div>
        <ul className="divide-y border-b">
          {lines.map((line) => (
            <CartLineItem key={line.key} line={line} large />
          ))}
        </ul>
        <Link href="/products" className="mt-6 inline-block text-sm underline underline-offset-4">
          Үргэлжлүүлэн үзэх
        </Link>
      </div>

      <aside className="h-fit space-y-5 rounded-2xl border bg-card p-6 lg:sticky lg:top-28">
        <h2 className="font-heading text-2xl">Захиалгын дүн</h2>
        <dl className="space-y-3 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Барааны дүн ({count} бараа)</dt>
            <dd className="tabular-nums">{formatPrice(subtotalMnt)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Хүргэлт (УБ, стандарт)</dt>
            <dd>{shippingMnt ? formatPrice(shippingMnt) : "Үнэгүй"}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Үүнд НӨАТ (10%)</dt>
            <dd className="text-muted-foreground tabular-nums">{formatPrice(vatIncluded(subtotalMnt + shippingMnt))}</dd>
          </div>
          <div className="flex justify-between border-t pt-4 text-base font-semibold">
            <dt>Нийт дүн (урьдчилсан)</dt>
            <dd className="tabular-nums">{formatPrice(subtotalMnt + shippingMnt)}</dd>
          </div>
        </dl>
        <CheckoutButton className="h-12 w-full rounded-full">
          <LockIcon /> Захиалах
        </CheckoutButton>
        <p className="text-center text-xs text-muted-foreground">
          Төлбөрийг QPay-ээр (Verify.MN) хийнэ. Шуурхай болон орон нутгийн хүргэлтийн үнийг дараагийн алхамд сонгоно.
        </p>
        <ul className="space-y-2.5 border-t pt-5 text-sm text-muted-foreground">
          <li className="flex items-center gap-2.5">
            <RotateCcwIcon className="size-4" /> Хуулийн дагуу буцаалт
          </li>
          <li className="flex items-center gap-2.5">
            <TruckIcon className="size-4" /> 1–2 ажлын өдөрт хүргэлтэд гарна
          </li>
        </ul>
      </aside>
    </div>
  );
}
