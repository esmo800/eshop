import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { BadgeCheckIcon, SparklesIcon } from "lucide-react";
import { ProductHero } from "@/components/shop/product-detail";
import { ProductCard, Stars } from "@/components/shop/product-card";
import { SectionHeading } from "@/components/shop/section-heading";
import { getAllProducts, getCatalog, getProduct, getProductReviews } from "@/server/catalog";
import { formatDate } from "@/lib/utils";
import { showSampleContent } from "@/lib/config";
import type { Product } from "@/lib/catalog";

export async function generateStaticParams() {
  return (await getCatalog()).products.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/products/[slug]">): Promise<Metadata> {
  const slug = (await params).slug;
  // The admin-edited SEO fields live on the full record; the storefront shape doesn't carry them.
  const product = (await getAllProducts()).products.find((p) => p.slug === slug && p.status === "active");
  if (!product) return {};
  const description = product.seoDescription ?? product.description;
  return {
    // seoTitle is written as a full title ("… | Maison"), so it skips the layout's "· Maison" template.
    title: product.seoTitle ? { absolute: product.seoTitle } : product.name,
    description,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: { type: "website", title: product.seoTitle ?? product.name, description, images: [product.image] },
  };
}

/** schema.org Product for search results: price in ₮ (VAT included), stock, and ratings only when there are reviews. */
function ProductJsonLd({ product }: { product: Product }) {
  const prices = product.variants.map((v) => v.priceMnt);
  const data = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description,
    image: product.gallery,
    sku: product.variants[0]?.sku,
    category: product.categoryName,
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "MNT",
      lowPrice: Math.min(...prices),
      highPrice: Math.max(...prices),
      offerCount: product.variants.length,
      availability: product.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    },
    ...(product.reviewCount > 0 && {
      aggregateRating: { "@type": "AggregateRating", ratingValue: product.rating, reviewCount: product.reviewCount },
    }),
  };
  // "<" is escaped so product text can never close the script tag.
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

// The params read sits inside <Suspense> so navigations stay instant; known slugs are prerendered anyway.
export default function ProductPage({ params }: PageProps<"/products/[slug]">) {
  return (
    <Suspense fallback={<PdpSkeleton />}>
      <ProductContent params={params} />
    </Suspense>
  );
}

function PdpSkeleton() {
  return (
    <div className="mx-auto grid max-w-7xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
      <Skeleton className="aspect-4/5 rounded-2xl" />
      <div className="space-y-4">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-12 w-3/4" />
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-24" />
        <Skeleton className="h-12 rounded-full" />
      </div>
    </div>
  );
}

async function ProductContent({ params }: { params: PageProps<"/products/[slug]">["params"] }) {
  const product = await getProduct((await params).slug);
  if (!product) notFound();
  const [{ products }, { reviews, breakdown }] = await Promise.all([getCatalog(), getProductReviews(product.id)]);

  const related = [...products.filter((p) => p.category === product.category), ...products]
    .filter((p, i, all) => p.slug !== product.slug && all.indexOf(p) === i)
    .slice(0, 4);

  const showSamples = showSampleContent();

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-12">
      <ProductJsonLd product={product} />
      <nav aria-label="Замын заагч" className="mb-8 text-xs text-muted-foreground">
        <Link href="/products" className="hover:text-foreground">
          Дэлгүүр
        </Link>
        {" / "}
        <Link href={`/categories/${product.category}`} className="hover:text-foreground">
          {product.categoryName}
        </Link>
        {" / "}
        <span className="text-foreground">{product.name}</span>
      </nav>

      <ProductHero product={product} />

      <section id="reviews" className="mt-28 scroll-mt-28">
        <SectionHeading eyebrow="Сэтгэгдэл" title="Худалдан авагчид юу гэж байна" />
        <div className="mt-10 grid gap-12 lg:grid-cols-[20rem_1fr] lg:gap-20">
          <div className="space-y-8">
            <div>
              <p className="font-heading text-6xl">{product.rating}</p>
              <Stars rating={product.rating} className="mt-2 [&_svg]:size-4" />
              <p className="mt-2 text-sm text-muted-foreground">{product.reviewCount} сэтгэгдэлд үндэслэв</p>
            </div>
            <ul className="space-y-2 text-sm">
              {breakdown.map((pct, i) => (
                <li key={i} className="flex items-center gap-3">
                  <span className="w-3 text-muted-foreground">{5 - i}</span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
                    <span className="block h-full rounded-full bg-caramel" style={{ width: `${pct}%` }} />
                  </span>
                  <span className="w-9 text-right text-muted-foreground tabular-nums">{pct}%</span>
                </li>
              ))}
            </ul>
            {/* Mock AI summary (the same text on every product): sample content, hidden unless SHOW_SAMPLE_CONTENT=true. */}
            {showSamples && product.reviewCount > 0 && (
              <div className="rounded-2xl bg-secondary p-5">
                <p className="flex items-center gap-2 text-xs font-medium tracking-wider uppercase">
                  <SparklesIcon className="size-4 text-caramel" /> Сэтгэгдлийн хураангуй
                </p>
                <p className="mt-3 text-sm leading-relaxed">
                  Худалдан авагчид хийц, чанарыг нь байнга магтаж, бодит байдал дээр бүр ч гоё харагддаг гэжээ. Цөөн хэд нь
                  хүргэлт бодсоноос арай удсан гэж дурдсан.
                </p>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {["Чанартай материал", "Зурагтайгаа адил", "Сайн савласан", "Үнэ цэнэтэй"].map((t) => (
                    <span key={t} className="rounded-full bg-background px-2.5 py-1 text-xs">
                      {t}
                    </span>
                  ))}
                </div>
                <p className="mt-4 text-[0.7rem] text-muted-foreground">Жишээ контент · бодит сэтгэгдлээс үүсгээгүй</p>
              </div>
            )}
          </div>

          <ul className="divide-y border-y">
            {reviews.length === 0 && <li className="py-10 text-sm text-muted-foreground">Сэтгэгдэл алга байна. Бараа хүргэгдсэний дараа худалдан авагч сэтгэгдэл бичих боломжтой.</li>}
            {reviews.map((r) => (
              <li key={r.id} className="grid gap-3 py-7 sm:grid-cols-[10rem_1fr] sm:gap-8">
                <div className="text-sm">
                  <p className="font-medium">{r.name}</p>
                  <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                    <BadgeCheckIcon className="size-3.5" /> Баталгаажсан худалдан авагч
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">{formatDate(r.date)}</p>
                </div>
                <div>
                  <Stars rating={r.rating} />
                  <p className="mt-3 font-medium">{r.title}</p>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{r.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mt-28">
        <SectionHeading eyebrow="Танд таалагдаж магадгүй" title="Хамт сайхан зохицох" href={`/categories/${product.category}`} cta={`Бусад ${product.categoryName.toLowerCase()}`} />
        <div className="mt-10 grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 lg:grid-cols-4">
          {related.map((p) => (
            <ProductCard key={p.slug} product={p} />
          ))}
        </div>
      </section>
    </div>
  );
}
