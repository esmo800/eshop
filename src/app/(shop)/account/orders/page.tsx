import type { Metadata } from "next";
import { OrderCard } from "@/components/account/order";
import { SectionHeading } from "@/components/shop/section-heading";
import { getMyOrders } from "@/server/orders";

export const metadata: Metadata = { title: "Orders" };

export default async function OrdersPage() {
  const orders = await getMyOrders();
  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <SectionHeading as="h1" eyebrow="Your account" title="Orders" />
        <p className="text-sm text-muted-foreground">{orders.length ? `${orders.length} ${orders.length === 1 ? "order" : "orders"}, newest first.` : "No orders yet."}</p>
      </div>
      <div className="space-y-3">
        {orders.map((o) => (
          <OrderCard key={o.id} order={o} />
        ))}
      </div>
    </div>
  );
}
