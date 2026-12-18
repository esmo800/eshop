import type { Metadata } from "next";
import Link from "next/link";
import { MapPinIcon, SparklesIcon } from "lucide-react";
import { DeleteAccountDialog, ProfileForm } from "@/components/account/account-forms";
import { AddressLines, OrderCard } from "@/components/account/order";
import { SectionHeading } from "@/components/shop/section-heading";
import { requireUser } from "@/lib/auth/server";
import { formatDate } from "@/lib/utils";
import { getMyOrders } from "@/server/orders";

export const metadata: Metadata = { title: "Your account" };

const card = "rounded-2xl border bg-card p-5 sm:p-6";
const cardTitle = "font-heading text-xl font-medium";

export default async function AccountPage() {
  const [user, orders] = await Promise.all([requireUser(), getMyOrders()]);
  const address = orders.find((o) => o.shippingAddress.line1)?.shippingAddress;
  const firstName = user.name.split(" ")[0] || "there";
  return (
    <div className="space-y-12">
      <div className="space-y-2">
        <SectionHeading as="h1" eyebrow="Your account" title={`Good to see you, ${firstName}.`} />
        <p className="text-sm text-muted-foreground">Member since {formatDate(user.createdAt)}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <section className={card}>
          <h2 className={cardTitle}>Profile</h2>
          <div className="mt-5">
            <ProfileForm name={user.name} email={user.email} />
          </div>
        </section>
        <section className={card}>
          <div className="flex items-center justify-between">
            <h2 className={cardTitle}>Default address</h2>
            <MapPinIcon className="size-4 text-caramel" />
          </div>
          {address ? (
            <>
              <p className="mt-5 text-sm font-medium">{address.name || user.name}</p>
              <AddressLines address={address} />
              <p className="mt-5 border-t pt-4 text-xs leading-5 text-muted-foreground">
                Saved from your last order. You can enter a different address at checkout.
              </p>
            </>
          ) : (
            <p className="mt-5 text-sm text-muted-foreground">No address yet. The one you use at checkout is saved here.</p>
          )}
        </section>
      </div>

      <section className="space-y-5">
        <div className="flex items-end justify-between gap-4">
          <h2 className="font-heading text-2xl font-medium">Recent orders</h2>
          <Link href="/account/orders" className="text-sm font-medium underline-offset-4 hover:underline">
            View all
          </Link>
        </div>
        <div className="space-y-3">
          {orders.length === 0 && <p className="rounded-2xl border border-dashed p-6 text-sm text-muted-foreground">No orders yet.</p>}
          {orders.slice(0, 2).map((o) => (
            <OrderCard key={o.id} order={o} />
          ))}
        </div>
      </section>

      <section className="space-y-5">
        <div>
          <h2 className="font-heading text-2xl font-medium">Your AI conversations</h2>
          <p className="mt-1 text-sm text-muted-foreground">Chats with the Maison assistant are saved to your account.</p>
        </div>
        {/* ponytail: chats aren't persisted yet (PLAN.md Phase 8); list them here once they are. */}
        <p className="flex items-center gap-3 rounded-2xl border border-dashed p-6 text-sm text-muted-foreground">
          <SparklesIcon className="size-4 shrink-0 text-caramel" /> No saved conversations yet.
        </p>
      </section>

      <section className="rounded-2xl border border-destructive/30 p-5 sm:p-6">
        <h2 className="font-heading text-xl font-medium">Delete account</h2>
        <p className="mt-2 max-w-xl text-sm text-muted-foreground">
          Permanently remove your profile, wishlist, reviews and AI conversations. Your past orders are kept for
          accounting but unlinked from you.
        </p>
        <div className="mt-5">
          <DeleteAccountDialog />
        </div>
      </section>
    </div>
  );
}
