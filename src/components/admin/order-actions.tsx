"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon, MailIcon, ReceiptTextIcon, RotateCcwIcon, TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { orderStatusLabel, type AdminOrder, type OrderStatus } from "@/lib/catalog";
import { ADMIN_NEXT, CARRIERS, REFUNDABLE } from "@/lib/order-flow";
import { formatPrice } from "@/lib/utils";
import { issueEbarimt, refundOrder, resendConfirmation, returnEbarimt, updateOrder } from "@/server/admin";
import type { AdminOrderLedger } from "@/server/orders";

export function ResendConfirmationButton({ order }: { order: AdminOrder }) {
  const [sending, setSending] = useState(false);
  const unpaid = order.status === "pending" || order.status === "cancelled";

  async function send() {
    setSending(true);
    const error = await resendConfirmation(Number(order.id)).catch(() => "Алдаа гарлаа.");
    setSending(false);
    if (error) toast.error("Баталгаажуулах имэйл илгээгдсэнгүй", { description: error });
    else toast.success("Баталгаажуулах имэйл илгээлээ", { description: order.customer.email });
  }

  return (
    <Button variant="outline" onClick={send} disabled={sending || unpaid}>
      {sending ? <Loader2Icon className="animate-spin" /> : <MailIcon />}
      Имэйл дахин илгээх
    </Button>
  );
}

/** Records a refund already paid by bank transfer. Never moves money itself. */
export function RefundDialog({ order, ledger }: { order: AdminOrder; ledger: AdminOrderLedger }) {
  const router = useRouter();
  const lateOnly = order.status === "cancelled" && ledger.needsRefund;
  const paidMnt = lateOnly ? (ledger.payments.find((p) => p.status === "paid_needs_refund")?.amountMnt ?? 0) : order.totalMnt;
  const maxMnt = paidMnt - order.refundedMnt;
  const allowed = (REFUNDABLE.includes(order.status) || lateOnly) && maxMnt > 0;

  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(maxMnt));
  const [bankReference, setBankReference] = useState("");
  const [reason, setReason] = useState("");
  const [restock, setRestock] = useState<Record<number, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amountMnt = Number(amount);
  const amountOk = Number.isInteger(amountMnt) && amountMnt > 0 && amountMnt <= maxMnt;
  const valid = amountOk && bankReference.trim().length >= 3 && reason.trim().length >= 3;

  async function confirm() {
    setBusy(true);
    setError(null);
    const res = await refundOrder(Number(order.id), {
      amountMnt,
      bankReference,
      reason,
      restock: Object.entries(restock)
        .filter(([, qty]) => qty > 0)
        .map(([itemId, qty]) => ({ itemId: Number(itemId), qty })),
    }).catch(() => ({ error: "Алдаа гарлаа." }));
    setBusy(false);
    if ("error" in res) return setError(res.error); // inline: a toast would sit over the dialog's buttons
    toast.success(`${formatPrice(amountMnt)} буцаалт бүртгэгдлээ`, { description: orderStatusLabel[res.status] });
    setOpen(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" disabled={!allowed} />}>
        <RotateCcwIcon /> Буцаалт
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{order.number}: буцаалт бүртгэх</DialogTitle>
          <DialogDescription>Хамгийн ихдээ {formatPrice(maxMnt)} буцаах боломжтой.</DialogDescription>
        </DialogHeader>

        <p role="note" className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
          Энэ товч мөнгө шилжүүлэхгүй. Эхлээд хэрэглэгчийн данс руу банкаар шилжүүлээд, гүйлгээний дугаарыг оруулна уу. Хэрэглэгчийн дансны мэдээллийг системд хадгалахгүй.
        </p>

        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="refund-amount">Буцаасан дүн</Label>
              <button type="button" className="text-xs text-muted-foreground hover:text-foreground hover:underline" onClick={() => setAmount(String(maxMnt))}>
                Бүтэн дүн
              </button>
            </div>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-sm text-muted-foreground">₮</span>
              <Input id="refund-amount" type="number" min={1} max={maxMnt} step="1" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!amountOk} className="pr-6 tabular-nums" />
            </div>
            {!amountOk && <p className="text-xs text-destructive">1₮-өөс {formatPrice(maxMnt)} хүртэлх бүхэл дүн оруулна уу.</p>}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="bank-reference">Банкны гүйлгээний дугаар</Label>
            <Input id="bank-reference" value={bankReference} onChange={(e) => setBankReference(e.target.value)} maxLength={100} className="font-mono text-xs" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="refund-reason">Шалтгаан</Label>
            <Textarea id="refund-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={2} />
          </div>
        </div>

        {!lateOnly && (
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-medium">Нөөцөд буцаах бараа</legend>
            {ledger.lines.map((l) => {
              const left = l.qty - l.restockedQty;
              const id = `restock-${l.id}`;
              const qty = restock[l.id] ?? 0;
              return (
                <div key={l.id} className="flex items-center gap-3 rounded-lg border p-2.5 text-sm">
                  <Checkbox id={id} disabled={!left} checked={qty > 0} onCheckedChange={(c) => setRestock((r) => ({ ...r, [l.id]: c ? left : 0 }))} />
                  <label htmlFor={id} className="min-w-0 flex-1 truncate">
                    {l.name}
                    {l.options && <span className="text-muted-foreground"> · {l.options}</span>}
                    {l.restockedQty > 0 && <span className="text-muted-foreground"> · {l.restockedQty} нь буцсан</span>}
                  </label>
                  <Input
                    type="number"
                    aria-label={`${l.name}: буцаах тоо`}
                    min={0}
                    max={left}
                    value={qty}
                    disabled={!left}
                    onChange={(e) => setRestock((r) => ({ ...r, [l.id]: Math.max(0, Math.min(left, Math.floor(Number(e.target.value) || 0))) }))}
                    className="h-8 w-16 tabular-nums"
                  />
                  <span className="w-10 text-xs text-muted-foreground">/ {left}</span>
                </div>
              );
            })}
          </fieldset>
        )}

        {error && (
          <p role="alert" className="text-sm text-destructive">
            Буцаалт бүртгэгдсэнгүй: {error}
          </p>
        )}

        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Болих</DialogClose>
          <Button variant="destructive" disabled={!valid || busy} onClick={confirm}>
            {busy && <Loader2Icon className="animate-spin" />}
            {amountOk ? `${formatPrice(amountMnt)} буцаалт бүртгэх` : "Буцаалт бүртгэх"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function FulfillmentCard({ order }: { order: AdminOrder }) {
  const router = useRouter();
  const next = ADMIN_NEXT[order.status];
  const options: OrderStatus[] = next ? [order.status, next] : [order.status];
  const items = options.map((v) => ({ value: v, label: orderStatusLabel[v] }));
  const carrierItems = CARRIERS.map((c) => ({ value: c, label: c }));
  const [status, setStatus] = useState<OrderStatus>(order.status);
  const [carrier, setCarrier] = useState<string>(order.carrier ?? "");
  const [tracking, setTracking] = useState(order.trackingNumber ?? "");
  const [notify, setNotify] = useState(true);
  const [saving, setSaving] = useState(false);
  const editable = ["paid", "processing", "shipped", "delivered"].includes(order.status);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await updateOrder(Number(order.id), { status, carrier: carrier as (typeof CARRIERS)[number] | "", trackingNumber: tracking, notify }).catch(() => null);
    setSaving(false);
    if (!res) return toast.error("Захиалгыг шинэчилж чадсангүй");
    if (res.error) return toast.error("Шинэчлэгдсэнгүй", { description: res.error });
    if (res.emailError) toast.warning("Шинэчлэгдсэн, гэхдээ имэйл илгээгдсэнгүй", { description: res.emailError });
    else toast.success("Шинэчлэгдлээ", { description: orderStatusLabel[status] + (res.emailed ? " · хэрэглэгчид имэйл илгээсэн" : "") });
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Хүргэлт</CardTitle>
      </CardHeader>
      <CardContent>
        {!editable ? (
          <p className="text-sm text-muted-foreground">«{orderStatusLabel[order.status]}» захиалгын хүргэлтийг өөрчлөхгүй.</p>
        ) : (
          <form onSubmit={save} className="grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="order-status">Төлөв</Label>
              <Select items={items} value={status} onValueChange={(v) => v && setStatus(v as OrderStatus)}>
                <SelectTrigger id="order-status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {items.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.value === order.status ? `${s.label} (одоогийн)` : `→ ${s.label}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="carrier">Хүргэгч</Label>
              <Select items={carrierItems} value={carrier || null} onValueChange={(v) => setCarrier(v ?? "")}>
                <SelectTrigger id="carrier" className="w-full">
                  <SelectValue placeholder="Сонгох" />
                </SelectTrigger>
                <SelectContent>
                  {carrierItems.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="tracking">Хяналтын дугаар эсвэл жолоочийн утас</Label>
              <Input id="tracking" value={tracking} onChange={(e) => setTracking(e.target.value)} maxLength={100} className="font-mono text-xs" />
            </div>
            <Label className="font-normal text-muted-foreground">
              <Checkbox checked={notify} onCheckedChange={(c) => setNotify(c === true)} />
              Хүргэлтэд гарах, хүргэгдэх үед хэрэглэгчид имэйл илгээх
            </Label>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2Icon className="animate-spin" />}
              Хадгалах
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

const RECEIPT_STATUS: Record<string, string> = { pending: "Хүлээгдэж буй", issued: "Олгосон", returned: "Цуцалсан", failed: "Амжилтгүй" };

export function EbarimtCard({ order, ledger, enabled }: { order: AdminOrder; ledger: AdminOrderLedger; enabled: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"issue" | "return" | null>(null);
  const live = ledger.receipts.some((r) => r.status === "pending" || r.status === "issued");
  const canIssue = enabled && !live && REFUNDABLE.includes(order.status) && order.totalMnt > order.refundedMnt;
  const returnFailed = ledger.receipts.some((r) => r.status === "issued" && r.error?.startsWith("return:"));

  async function run(kind: "issue" | "return") {
    setBusy(kind);
    const error = await (kind === "issue" ? issueEbarimt : returnEbarimt)(Number(order.id)).catch(() => "Алдаа гарлаа.");
    setBusy(null);
    if (error) toast.error("eBarimt", { description: error });
    else toast.success(kind === "issue" ? "eBarimt олголоо" : "eBarimt цуцаллаа");
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>eBarimt</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        <p className="text-muted-foreground">
          {ledger.ebarimtType === "business" ? `Байгууллага · регистр ${ledger.ebarimtRegNo ?? "—"}` : `Хувь хүн${ledger.ebarimtConsumerNo ? ` · ${ledger.ebarimtConsumerNo}` : ""}`}
        </p>
        {!enabled && <p className="text-muted-foreground">eBarimt идэвхгүй (EBARIMT_ENABLED=false).</p>}
        {ledger.receipts.map((r) => (
          <div key={r.id} className="rounded-lg border p-3">
            <div className="flex justify-between gap-2">
              <span className="font-medium">
                {RECEIPT_STATUS[r.status] ?? r.status}
                {r.kind === "reissue" && " · дахин олгосон"}
              </span>
              <span className="tabular-nums">{formatPrice(r.amountMnt)}</span>
            </div>
            {r.ddtd && <p className="mt-1 font-mono text-xs break-all text-muted-foreground">ДДТД {r.ddtd}</p>}
            {r.lottery && <p className="text-xs text-muted-foreground">Сугалаа {r.lottery}</p>}
            {r.error && <p className="mt-1 text-xs text-destructive">{r.error}</p>}
          </div>
        ))}
        {canIssue && (
          <Button variant="outline" onClick={() => run("issue")} disabled={busy !== null}>
            {busy === "issue" ? <Loader2Icon className="animate-spin" /> : <ReceiptTextIcon />} eBarimt олгох
          </Button>
        )}
        {enabled && returnFailed && (
          <Button variant="outline" onClick={() => run("return")} disabled={busy !== null}>
            {busy === "return" && <Loader2Icon className="animate-spin" />} Цуцлахыг дахин оролдох
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
