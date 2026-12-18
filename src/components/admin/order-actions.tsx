"use client";

import { useState } from "react";
import { Loader2Icon, MailIcon, RotateCcwIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { orderStatusLabel, type AdminOrder, type OrderStatus } from "@/lib/catalog";
import { refundOrder, resendConfirmation, updateOrder } from "@/server/admin";
import { formatPrice } from "@/lib/utils";

const STATUS_ITEMS = Object.entries(orderStatusLabel).map(([value, label]) => ({ value, label }));
const CARRIERS = ["UPS", "USPS", "FedEx", "DHL"].map((c) => ({ value: c, label: c }));

export function ResendConfirmationButton({ order }: { order: AdminOrder }) {
  const [sending, setSending] = useState(false);

  async function send() {
    setSending(true);
    const error = await resendConfirmation(Number(order.id)).catch(() => "Something went wrong.");
    setSending(false);
    if (error) toast.error("Confirmation not sent", { description: error });
    else toast.success("Confirmation sent", { description: order.customer.email });
  }

  return (
    <Button variant="outline" onClick={send} disabled={sending || order.status === "pending"}>
      {sending ? <Loader2Icon className="animate-spin" /> : <MailIcon />}
      Resend confirmation
    </Button>
  );
}

export function RefundDialog({ order }: { order: AdminOrder }) {
  const maxMnt = order.totalMnt - order.refundedMnt;
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(maxMnt));
  const [restock, setRestock] = useState<string[]>([]);
  const [refunding, setRefunding] = useState(false);
  const amountMnt = Math.round(Number(amount));
  const valid = Number.isInteger(Number(amount)) && amountMnt > 0 && amountMnt <= maxMnt;

  async function confirm() {
    setRefunding(true);
    const error = await refundOrder(Number(order.id), amountMnt, restock).catch(() => "Something went wrong.");
    setRefunding(false);
    if (error) return toast.error("Refund failed", { description: error });
    toast.success(`Refunded ${formatPrice(amountMnt)}`, { description: restock.length ? "Items restocked" : undefined });
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" disabled={maxMnt <= 0 || order.status === "pending"} />}>
        <RotateCcwIcon /> Refund
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Refund {order.number}</DialogTitle>
          <DialogDescription>
            Refunds go back to {order.payment}. Up to {formatPrice(maxMnt)} can be refunded.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="refund-amount">Amount</Label>
            <button
              type="button"
              className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              onClick={() => setAmount(String(maxMnt))}
            >
              Refund max
            </button>
          </div>
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-sm text-muted-foreground">₮</span>
            <Input
              id="refund-amount"
              type="number"
              min={0}
              max={maxMnt}
              step="1"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              aria-invalid={!valid}
              className="pr-6 tabular-nums"
            />
          </div>
          {!valid && <p className="text-xs text-destructive">Enter a whole amount between 1₮ and {formatPrice(maxMnt)}.</p>}
        </div>

        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">Restock items</legend>
          {order.items.map((it) => {
            const id = `restock-${it.slug}`;
            return (
              <label key={it.slug} htmlFor={id} className="flex items-center gap-3 rounded-lg border p-2.5 text-sm">
                <Checkbox
                  id={id}
                  checked={restock.includes(it.slug)}
                  onCheckedChange={(c) => setRestock((r) => (c ? [...r, it.slug] : r.filter((s) => s !== it.slug)))}
                />
                <span className="min-w-0 flex-1 truncate">
                  {it.qty} × {it.name}
                  {it.options && <span className="text-muted-foreground"> · {it.options}</span>}
                </span>
                <span className="text-muted-foreground tabular-nums">{formatPrice(it.unitPriceMnt * it.qty)}</span>
              </label>
            );
          })}
        </fieldset>

        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <Button variant="destructive" disabled={!valid || refunding} onClick={confirm}>
            {refunding && <Loader2Icon className="animate-spin" />}
            Refund {valid ? formatPrice(amountMnt) : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function FulfillmentCard({ order }: { order: AdminOrder }) {
  const [status, setStatus] = useState<OrderStatus>(order.status);
  const [carrier, setCarrier] = useState(order.carrier ?? "UPS");
  const [tracking, setTracking] = useState(order.trackingNumber ?? "");
  const [notify, setNotify] = useState(true);
  const [saving, setSaving] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await updateOrder(Number(order.id), { status, carrier, trackingNumber: tracking, notify }).catch(() => null);
    setSaving(false);
    if (!res) toast.error("Couldn’t update the order");
    else if (res.emailError) toast.warning("Order updated, but the email wasn’t sent", { description: res.emailError });
    else toast.success("Order updated", { description: orderStatusLabel[status] + (res.emailed ? " · customer emailed" : "") });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Fulfillment</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={save} className="grid gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="order-status">Status</Label>
            <Select items={STATUS_ITEMS} value={status} onValueChange={(v) => v && setStatus(v as OrderStatus)}>
              <SelectTrigger id="order-status" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_ITEMS.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-[7rem_1fr] gap-2">
            <div className="grid gap-1.5">
              <Label htmlFor="carrier">Carrier</Label>
              <Select items={CARRIERS} value={carrier} onValueChange={(v) => v && setCarrier(v)}>
                <SelectTrigger id="carrier" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CARRIERS.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="tracking">Tracking number</Label>
              <Input id="tracking" value={tracking} onChange={(e) => setTracking(e.target.value)} className="font-mono text-xs" />
            </div>
          </div>
          <Label className="font-normal text-muted-foreground">
            <Checkbox checked={notify} onCheckedChange={(c) => setNotify(c === true)} />
            Email the customer when it ships or is delivered
          </Label>
          <Button type="submit" disabled={saving}>
            {saving && <Loader2Icon className="animate-spin" />}
            Save fulfillment
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
