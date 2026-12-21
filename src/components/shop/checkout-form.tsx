"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { Loader2Icon, LockIcon } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { REGIONS, UB, UB_DISTRICTS, isUB } from "@/lib/address-data";
import { FREE_SHIPPING_UB_MNT, HOLD_MINUTES, SHIPPING, type ShippingMethod } from "@/lib/config";
import { methodsFor, priceOrder } from "@/lib/pricing";
import { cn, formatPrice } from "@/lib/utils";
import { startCheckout } from "@/server/checkout-actions";
import { useCartDetails, useStore } from "./store";

const field = "h-11";
const select = "h-11 w-full rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";
const radio = "size-4 shrink-0 accent-primary";

/** Address, delivery and eBarimt. Totals here are for display; the server prices the order again from the database. */
export function CheckoutForm({ defaultName }: { defaultName: string }) {
  const { ready } = useStore();
  const { lines } = useCartDetails();
  const [region, setRegion] = useState<string>(UB);
  const [method, setMethod] = useState<ShippingMethod>("ub_standard");
  const [ebarimt, setEbarimt] = useState<"citizen" | "business">("citizen");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const router = useRouter();

  if (!ready) return <Skeleton className="h-[36rem] rounded-2xl" />;
  if (!lines.length)
    return (
      <div className="rounded-2xl border border-dashed px-6 py-16 text-center">
        <p className="font-heading text-2xl">Таны сагс хоосон байна</p>
        <Link href="/products" className={cn(buttonVariants({ size: "lg" }), "mt-6 h-11 rounded-full px-6")}>
          Дэлгүүр үзэх
        </Link>
      </div>
    );

  const methods = methodsFor(region);
  const activeMethod = methods.includes(method) ? method : methods[0];
  const price = priceOrder(
    lines.map((l) => ({ priceMnt: l.unitPriceMnt, qty: l.qty })),
    activeMethod,
  );

  function onRegion(next: string) {
    setRegion(next);
    setMethod(methodsFor(next)[0]);
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const values = Object.fromEntries([...f.entries()].map(([k, v]) => [k, String(v)]));
    start(async () => {
      const res = await startCheckout({ ...values, shippingMethod: activeMethod }).catch(() => ({ error: "Алдаа гарлаа. Дахин оролдоно уу." }));
      if ("url" in res) return router.push(res.url);
      if ("signIn" in res) return router.push("/auth/sign-in?next=/checkout");
      setErrors(("fieldErrors" in res && res.fieldErrors) || {});
      toast.error(res.error);
    });
  }

  const err = (name: string) =>
    errors[name] ? (
      <p id={`${name}-error`} className="text-xs text-destructive">
        {errors[name]}
      </p>
    ) : null;
  const invalid = (name: string) => ({ "aria-invalid": !!errors[name] || undefined, "aria-describedby": errors[name] ? `${name}-error` : undefined });

  return (
    <form method="post" onSubmit={submit} className="grid gap-10 lg:grid-cols-[1fr_24rem] lg:gap-16" noValidate>
      <div className="space-y-10">
        <fieldset className="space-y-4">
          <legend className="mb-4 font-heading text-2xl">Хүргэлтийн хаяг</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="name">Хүлээн авагчийн нэр</Label>
              <Input id="name" name="name" autoComplete="name" defaultValue={defaultName} required className={field} {...invalid("name")} />
              {err("name")}
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone">Утас</Label>
              <Input id="phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel" placeholder="99112233" maxLength={8} required className={field} {...invalid("phone")} />
              {err("phone")}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="region">Аймаг / хот</Label>
              <select id="region" name="region" value={region} onChange={(e) => onRegion(e.target.value)} className={select} {...invalid("region")}>
                {REGIONS.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
              {err("region")}
            </div>
            <div className="space-y-2">
              <Label htmlFor="district">{isUB(region) ? "Дүүрэг" : "Сум"}</Label>
              {isUB(region) ? (
                <select key="ub" id="district" name="district" defaultValue="" className={select} {...invalid("district")}>
                  <option value="" disabled>
                    Сонгох
                  </option>
                  {UB_DISTRICTS.map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
              ) : (
                <Input key="rural" id="district" name="district" required className={field} {...invalid("district")} />
              )}
              {err("district")}
            </div>
            <div className="space-y-2">
              <Label htmlFor="khoroo">{isUB(region) ? "Хороо" : "Баг"}</Label>
              <Input id="khoroo" name="khoroo" placeholder={isUB(region) ? "1-р хороо" : ""} required className={field} {...invalid("khoroo")} />
              {err("khoroo")}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="line1">Дэлгэрэнгүй хаяг</Label>
            <Input id="line1" name="line1" autoComplete="street-address" placeholder="Гудамж, байр, орц, тоот" required className={field} {...invalid("line1")} />
            {err("line1")}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-4 font-heading text-2xl">Хүргэлт</legend>
          <div className="space-y-3">
            {methods.map((m) => {
              const cost = m === "ub_standard" && price.subtotalMnt >= FREE_SHIPPING_UB_MNT ? 0 : SHIPPING[m].mnt;
              return (
                <label key={m} className="flex cursor-pointer items-center gap-3 rounded-xl border p-4 has-checked:border-foreground">
                  <input type="radio" name="shippingMethod" value={m} checked={activeMethod === m} onChange={() => setMethod(m)} className={radio} />
                  <span className="flex-1 text-sm">{SHIPPING[m].label}</span>
                  <span className="text-sm font-medium">{cost ? formatPrice(cost) : "Үнэгүй"}</span>
                </label>
              );
            })}
          </div>
          {isUB(region) && price.subtotalMnt < FREE_SHIPPING_UB_MNT && (
            <p className="mt-3 text-xs text-muted-foreground">УБ-д {formatPrice(FREE_SHIPPING_UB_MNT)}-өөс дээш захиалгын стандарт хүргэлт үнэгүй.</p>
          )}
          {err("shippingMethod")}
        </fieldset>

        <fieldset>
          <legend className="mb-1 font-heading text-2xl">НӨАТ-ын баримт (eBarimt)</legend>
          <p className="mb-4 text-sm text-muted-foreground">Баримтыг хэний нэр дээр авах вэ?</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ["citizen", "Хувь хүн"],
                ["business", "Байгууллага"],
              ] as const
            ).map(([value, label]) => (
              <label key={value} className="flex cursor-pointer items-center gap-3 rounded-xl border p-4 text-sm has-checked:border-foreground">
                <input type="radio" name="ebarimtType" value={value} checked={ebarimt === value} onChange={() => setEbarimt(value)} className={radio} />
                {label}
              </label>
            ))}
          </div>
          <div className="mt-4 max-w-xs space-y-2">
            {ebarimt === "business" ? (
              <>
                <Label htmlFor="ebarimtRegNo">Байгууллагын регистр</Label>
                <Input key="reg" id="ebarimtRegNo" name="ebarimtRegNo" inputMode="numeric" maxLength={7} placeholder="7 оронтой" className={field} {...invalid("ebarimtRegNo")} />
                {err("ebarimtRegNo")}
              </>
            ) : (
              <>
                <Label htmlFor="ebarimtConsumerNo">eBarimt-ийн хэрэглэгчийн дугаар (заавал биш)</Label>
                <Input key="consumer" id="ebarimtConsumerNo" name="ebarimtConsumerNo" inputMode="numeric" maxLength={8} placeholder="8 оронтой" className={field} {...invalid("ebarimtConsumerNo")} />
                {err("ebarimtConsumerNo")}
              </>
            )}
          </div>
        </fieldset>
      </div>

      <aside className="h-fit space-y-5 rounded-2xl border bg-card p-6 lg:sticky lg:top-28">
        <h2 className="font-heading text-2xl">Захиалга</h2>
        <ul className="space-y-3">
          {lines.map((l) => (
            <li key={l.key} className="flex items-center gap-3 text-sm">
              <span className="relative size-12 shrink-0 overflow-hidden rounded-md bg-muted">
                <Image src={l.product.image} alt="" fill sizes="48px" className="object-cover" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{l.product.name}</span>
                <span className="text-xs text-muted-foreground">
                  {[l.color, l.size].filter(Boolean).join(" · ")}
                  {(l.color || l.size) && " · "}
                  {l.qty} ш
                </span>
              </span>
              <span className="tabular-nums">{formatPrice(l.lineTotalMnt)}</span>
            </li>
          ))}
        </ul>
        <dl className="space-y-3 border-t pt-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Барааны дүн</dt>
            <dd className="tabular-nums">{formatPrice(price.subtotalMnt)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Хүргэлт</dt>
            <dd className="tabular-nums">{price.shippingMnt ? formatPrice(price.shippingMnt) : "Үнэгүй"}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Үүнд НӨАТ (10%)</dt>
            <dd className="text-muted-foreground tabular-nums">{formatPrice(price.taxMnt)}</dd>
          </div>
          <div className="flex justify-between border-t pt-4 text-base font-semibold">
            <dt>Нийт</dt>
            <dd className="tabular-nums" data-testid="checkout-total">
              {formatPrice(price.totalMnt)}
            </dd>
          </div>
        </dl>
        <Button type="submit" size="lg" className="h-12 w-full rounded-full" disabled={pending}>
          {pending ? <Loader2Icon className="animate-spin" /> : <LockIcon />} QPay-ээр төлөх
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          Бараа таны нэр дээр {HOLD_MINUTES} минут хадгалагдана. Энэ хугацаанд QPay-ээр төлнө үү.
        </p>
      </aside>
    </form>
  );
}
