import type { Metadata } from "next";
import { VisualSearch } from "@/components/shop/visual-search";

export const metadata: Metadata = { title: "Search with a photo" };

export default function VisualSearchPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:py-16">
      <p className="text-xs tracking-[0.25em] text-muted-foreground uppercase">Visual search</p>
      <h1 className="mt-3 font-heading text-4xl tracking-tight sm:text-5xl">Search with a photo</h1>
      <p className="mt-3 mb-10 max-w-xl text-muted-foreground">Show us what you love and we’ll find pieces with the same feel.</p>
      <VisualSearch />
    </div>
  );
}
