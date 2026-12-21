"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon, QrCodeIcon, RotateCwIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/utils";
import { cancelMyOrder, retryInvoice } from "@/server/checkout-actions";

type Props = {
  orderId: number;
  number: string;
  totalMnt: number;
  holdExpiresAt: string | null;
  mock: boolean;
  payment: { status: string; qrImage: string | null; qrText: string | null; urls: { name: string; logo?: string; link: string }[] } | null;
};

const POLL_MS = 3_000;

/** Asks the status route once; it releases an expired hold (and revalidates the catalog) server-side. */
export function ReleaseExpiredHold({ orderId }: { orderId: number }) {
  useEffect(() => {
    fetch(`/api/payments/${orderId}/status`, { cache: "no-store" }).catch(() => {});
  }, [orderId]);
  return null;
}

/** QPay QR + bank app links, a countdown for the stock hold, and a 3 s poll. Payment is confirmed by the server only. */
export function PayPanel({ orderId, number, totalMnt, holdExpiresAt, mock, payment }: Props) {
  const router = useRouter();
  const [now, setNow] = useState(() => Date.now());
  const [busy, start] = useTransition();
  const left = holdExpiresAt ? Math.max(0, Date.parse(holdExpiresAt) - now) : 0;

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    if (payment?.status !== "open") return;
    let stopped = false;
    const poll = async () => {
      if (stopped || document.hidden) return;
      const res = await fetch(`/api/payments/${orderId}/status`, { cache: "no-store" }).catch(() => null);
      if (!res?.ok || stopped) return;
      const body: { status: string; payment: string | null } = await res.json();
      if (body.status !== "pending" || body.payment !== "open") {
        stopped = true;
        router.refresh(); // the server page decides: success redirect, cancelled or needs-refund notice
      }
    };
    const timer = setInterval(poll, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [payment?.status, orderId, router]);

  // When the hold runs out, let the server release it and show the cancelled state.
  useEffect(() => {
    if (holdExpiresAt && left === 0) router.refresh();
  }, [left, holdExpiresAt, router]);

  const mm = String(Math.floor(left / 60_000)).padStart(2, "0");
  const ss = String(Math.floor((left % 60_000) / 1_000)).padStart(2, "0");

  const cancel = () =>
    start(async () => {
      await cancelMyOrder(orderId);
      router.refresh();
    });
  const retry = () =>
    start(async () => {
      const r = await retryInvoice(orderId);
      if (r.error) toast.error(r.error);
      router.refresh();
    });
  const mockPay = (extra: Record<string, unknown> = {}) =>
    start(async () => {
      const res = await fetch("/api/verify/mock/pay", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orderId, ...extra }) });
      if (!res.ok) toast.error("Mock төлбөр амжилтгүй");
      router.refresh();
    });

  const qrSrc = payment?.qrImage ? (payment.qrImage.startsWith("data:") ? payment.qrImage : `data:image/png;base64,${payment.qrImage}`) : null;

  return (
    <div className="space-y-8">
      <div className="text-center">
        <p className="text-sm text-muted-foreground">Захиалга {number}</p>
        <h1 className="mt-2 font-heading text-4xl tracking-tight">QPay-ээр төлөх</h1>
        <p className="mt-3 text-3xl font-semibold tabular-nums" data-testid="pay-total">
          {formatPrice(totalMnt)}
        </p>
        <p className="mt-2 text-sm text-muted-foreground" aria-live="polite">
          Бараа таны нэр дээр <span className="font-medium text-foreground tabular-nums">{mm}:{ss}</span> хадгалагдана
        </p>
      </div>

      {payment?.status === "open" ? (
        <div className="grid gap-8 rounded-2xl border bg-card p-6 sm:grid-cols-[16rem_1fr] sm:p-8">
          <div className="mx-auto">
            {qrSrc ? (
              // eslint-disable-next-line @next/next/no-img-element -- inline data URL from Verify.MN
              <img src={qrSrc} alt="QPay QR код" width={256} height={256} className="size-64 rounded-lg" />
            ) : (
              <div className="grid size-64 place-items-center rounded-lg border border-dashed text-center text-xs text-muted-foreground" data-testid="mock-qr">
                <span>
                  <QrCodeIcon className="mx-auto mb-2 size-10" />
                  {mock ? "Туршилтын горим (mock): QR байхгүй" : "QR код ачаалж байна"}
                </span>
              </div>
            )}
          </div>
          <div className="space-y-4">
            <p className="text-sm">Банкны апп-аараа QR кодыг уншуулах эсвэл утсан дээрээ доорх банкаа сонгоно уу.</p>
            <ul className="grid grid-cols-2 gap-2">
              {payment.urls.map((u) => (
                <li key={u.name}>
                  <a href={u.link} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-muted" rel="noopener noreferrer">
                    {u.logo && (
                      // eslint-disable-next-line @next/next/no-img-element -- bank logos come from QPay's CDN
                      <img src={u.logo} alt="" width={20} height={20} className="size-5 rounded" />
                    )}
                    <span className="truncate">{u.name}</span>
                  </a>
                </li>
              ))}
            </ul>
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2Icon className="size-3 animate-spin" /> Төлбөрийг автоматаар шалгаж байна…
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border bg-card p-8 text-center">
          <p className="font-medium">Нэхэмжлэх үүсгэж чадсангүй</p>
          <p className="mt-2 text-sm text-muted-foreground">Төлбөрийн систем түр хариу өгсөнгүй. Таны бараа хадгалагдсан хэвээр байна.</p>
          <Button className="mt-5 rounded-full" onClick={retry} disabled={busy}>
            {busy ? <Loader2Icon className="animate-spin" /> : <RotateCwIcon />} Дахин оролдох
          </Button>
        </div>
      )}

      {mock && payment?.status === "open" && (
        <div className="rounded-2xl border border-dashed border-caramel p-5 text-sm">
          <p className="font-medium">Туршилтын горим (VERIFY_MN_MODE=mock)</p>
          <p className="mt-1 text-muted-foreground">Бодит мөнгө шилжихгүй. Банкаар төлсөн мэт дуурайна.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => mockPay()} disabled={busy}>
              Төлсөнд тооцох
            </Button>
            <Button size="sm" variant="outline" onClick={() => mockPay({ callback: false })} disabled={busy}>
              Callback-гүй төлөх
            </Button>
          </div>
        </div>
      )}

      <div className="text-center">
        <Button variant="ghost" onClick={cancel} disabled={busy} className="text-muted-foreground">
          Захиалга цуцлах
        </Button>
      </div>
    </div>
  );
}
