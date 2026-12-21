import type { MetadataRoute } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { getAllProducts } from "@/server/catalog";

const LEGAL = ["terms", "privacy", "shipping-returns"];

// Storefront pages only: account, cart, checkout and admin are private and kept out (see robots.ts).
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  "use cache";
  cacheTag("products"); // product edits already revalidate this tag
  cacheLife("hours");
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const { products, categories } = await getAllProducts();
  const active = products.filter((p) => p.status === "active");
  return [
    { url: base, changeFrequency: "daily", priority: 1 },
    { url: `${base}/products`, changeFrequency: "daily", priority: 0.9 },
    ...categories.map((c) => ({ url: `${base}/categories/${c.slug}`, changeFrequency: "weekly" as const, priority: 0.8 })),
    ...active.map((p) => ({ url: `${base}/products/${p.slug}`, lastModified: p.updatedAt, changeFrequency: "weekly" as const, priority: 0.7 })),
    ...LEGAL.map((slug) => ({ url: `${base}/legal/${slug}`, changeFrequency: "yearly" as const, priority: 0.2 })),
  ];
}
