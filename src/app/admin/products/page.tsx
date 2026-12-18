import type { Metadata } from "next";
import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import { ProductsTable } from "@/components/admin/products-table";
import { buttonVariants } from "@/components/ui/button";
import { requireAdmin } from "@/lib/auth/server";
import { getAllProducts } from "@/server/catalog";

export const metadata: Metadata = { title: "Products" };

export default async function ProductsPage() {
  await requireAdmin();
  const { products } = await getAllProducts();
  return (
    <>
      <PageHeader
        title="Products"
        description="Catalog, pricing and publishing status."
        actions={
          <Link href="/admin/products/new" className={buttonVariants()}>
            <PlusIcon /> New product
          </Link>
        }
      />
      <div className="p-8">
        <ProductsTable products={products} />
      </div>
    </>
  );
}
