import type { Metadata } from "next";
import { InventoryTable } from "@/components/admin/inventory-table";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/auth/server";
import { getAllProducts } from "@/server/catalog";

export const metadata: Metadata = { title: "Inventory" };

export default async function InventoryPage() {
  await requireAdmin();
  const rows = (await getAllProducts()).products.flatMap((p) =>
    p.variants.map((v) => ({ ...v, productId: p.id, productSlug: p.slug, productName: p.name, image: p.image })),
  );
  return (
    <>
      <PageHeader title="Inventory" description="Stock levels for every variant. Edit a number and tab away to save." />
      <div className="p-8">
        <InventoryTable rows={rows} />
      </div>
    </>
  );
}
