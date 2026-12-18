import type { Metadata } from "next";
import { OrdersTable } from "@/components/admin/orders-table";
import { PageHeader } from "@/components/admin/page-header";
import { getAdminOrders } from "@/server/orders";

export const metadata: Metadata = { title: "Orders" };

export default async function OrdersPage() {
  const orders = await getAdminOrders(); // checks admin
  return (
    <>
      <PageHeader title="Orders" description="Fulfil, track and refund customer orders." />
      <div className="p-8">
        <OrdersTable orders={orders} />
      </div>
    </>
  );
}
