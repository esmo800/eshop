import Image from "next/image";
import Link from "next/link";
import {
  ArrowRightIcon,
  ArrowUpIcon,
  CameraIcon,
  MessageCircleIcon,
  RotateCcwIcon,
  ScaleIcon,
  ShieldCheckIcon,
  SparklesIcon,
  StarIcon,
  TruckIcon,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { HeroScroll } from "@/components/shop/hero-scroll";
import { LogoMark } from "@/components/shop/logo";
import { ProductCard } from "@/components/shop/product-card";
import { Eyebrow, SectionHeading } from "@/components/shop/section-heading";
import { getCatalog } from "@/server/catalog";
import { cn, formatPrice } from "@/lib/utils";
import { FREE_SHIPPING_UB_MNT, GIFTS_UNDER_MNT, showSampleContent } from "@/lib/config";

const PERKS = [
  { icon: TruckIcon, title: "Үнэгүй хүргэлт", text: `УБ-д ${formatPrice(FREE_SHIPPING_UB_MNT)}-өөс дээш` },
  { icon: ShieldCheckIcon, title: "Найдвартай төлбөр", text: "QPay-ээр (Verify.MN)" },
  { icon: RotateCcwIcon, title: "Буцаалт", text: "Хуулийн дагуу" },
  { icon: SparklesIcon, title: "AI зөвлөх", text: "Юу ч асууж болно" },
];

const AI_FEATURES = [
  { icon: MessageCircleIcon, title: "Энгийн үгээр асуу", text: `“${formatPrice(GIFTS_UNDER_MNT)}-өөс доош дулаахан бэлэг” гэж бичих нь шүүлтүүрээс илүү үр дүнтэй.` },
  { icon: CameraIcon, title: "Зургаар хайх", text: "Таалагдсан зүйлийнхээ зургийг оруулбал ижил төрлийн барааг олж өгнө." },
  { icon: ScaleIcon, title: "Зэрэгцүүлж харьцуулах", text: "Дөрөв хүртэлх бараа сонгоод аль нь танд тохирохыг тодорхой харна." },
];

// Sample testimonials: written by us, not by customers and not from the reviews table. Shown only with
// SHOW_SAMPLE_CONTENT=true and always labelled as sample content (keep it off in production).
const TESTIMONIALS = [
  { name: "Ану Б.", place: "Улаанбаатар", product: "Дюн шавар ваар", quote: "Бодит байдал дээр бүр ч гоё. Паалангийн зөөлөн цэгүүд өглөөний гэрэлд гялалзана." },
  { name: "Тэмүүлэн Г.", place: "Дархан", product: "Хуниастай маалинган дэнлүү", quote: "Зөвлөхөөс уншихад тохиромжтой гэрэл асуухад хэдхэн секундэд оллоо. Савлагаа нь ч гоё." },
  { name: "Сарнай Д.", place: "Эрдэнэт", product: "Мерино свитер", quote: "Миний хамгийн зөөлөн цамц. Нэгийг аваад, долоо хоногийн дараа дахиад нэгийг авсан." },
];

export default async function Home() {
  const { products, categories } = await getCatalog();
  const featuredProducts = products.slice(0, 4);
  const heroProduct = products.find((p) => p.slug === "pleated-linen-table-lamp") ?? products[0]; // the pleated lamp is in the hero photo
  const giftPicks = products.filter((p) => p.priceMnt < GIFTS_UNDER_MNT).slice(0, 2);
  const showSamples = showSampleContent();
  return (
    <div className="space-y-24 md:space-y-32">
      {/* Hero + perks: the perks card overlaps the bottom edge of the full-bleed photo */}
      <div>
        <HeroScroll src="/videos/hero-day-night.mp4" poster="/videos/hero-day-night-poster.jpg">
          <div className="relative mx-auto flex w-full max-w-7xl items-start px-4 pt-32 transition-colors duration-700 group-data-night/hero:text-background sm:px-6 md:items-center md:pt-18">
            <div className="max-w-xl space-y-8">
              <Eyebrow className="text-current opacity-75">Өвлийн шилмэл · 2026</Eyebrow>
              <h1 className="font-heading text-5xl leading-[1.02] font-medium tracking-tight text-balance sm:text-6xl lg:text-7xl">
                <em className="font-normal text-caramel">Өдөр тутмын</em> амьдралд зориулсан шилмэл эд зүйлс.
              </h1>
              <p className="max-w-md text-lg text-pretty opacity-75">
                Тавилга, шавар эдлэл, нэхмэл, сүлжмэл. Удаан бодож сонгосон, олон жил хэрэглэхээр хийгдсэн.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link
                  href="/products"
                  className={cn(
                    buttonVariants({ size: "lg" }),
                    "h-12 rounded-full px-7",
                    // espresso by day, cream by night
                    "transition-colors duration-700 group-data-night/hero:bg-background group-data-night/hero:text-foreground",
                  )}
                >
                  Цуглуулга үзэх <ArrowRightIcon data-icon="inline-end" />
                </Link>
                <Link
                  href="#assistant"
                  className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12 rounded-full bg-background/70 px-6 text-foreground backdrop-blur")}
                >
                  <SparklesIcon data-icon="inline-start" /> AI зөвлөхөөс асуух
                </Link>
              </div>
            </div>
          </div>

          {heroProduct && (
            <div className="absolute inset-x-0 bottom-24 hidden lg:block">
              <div className="mx-auto flex max-w-7xl justify-end px-6">
                <Link
                  href={`/products/${heroProduct.slug}`}
                  className="flex items-center gap-3 rounded-2xl bg-card/90 p-2 pr-4 shadow-lg shadow-primary/10 backdrop-blur transition-transform hover:-translate-y-0.5"
                >
                  <span className="relative size-14 overflow-hidden rounded-xl bg-muted">
                    <Image src={heroProduct.image} alt="" fill sizes="56px" className="object-cover" />
                  </span>
                  <span className="text-sm">
                    <span className="block text-[0.65rem] tracking-[0.2em] text-muted-foreground uppercase">Энэ өрөөнд</span>
                    <span className="block font-medium">{heroProduct.name}</span>
                    <span className="text-muted-foreground">{formatPrice(heroProduct.priceMnt)}</span>
                  </span>
                  <ArrowRightIcon className="ml-2 size-4" />
                </Link>
              </div>
            </div>
          )}
        </HeroScroll>

        {/* Perks: gap-px over bg-border draws the dividers at every breakpoint */}
        <section className="relative mx-auto -mt-12 max-w-7xl px-4 sm:px-6">
          <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border shadow-xl shadow-primary/5 md:grid-cols-4">
            {PERKS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex flex-col items-start gap-3 bg-card p-5 sm:flex-row sm:items-center sm:gap-4 md:justify-center md:p-6">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-secondary">
                  <Icon className="size-5" strokeWidth={1.5} />
                </span>
                <span>
                  <span className="block text-sm font-medium">{title}</span>
                  <span className="block text-xs text-muted-foreground">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Categories */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6">
        <SectionHeading eyebrow="Ангилал" title="Ангиллаар үзэх" href="/products" cta="Бүгдийг үзэх" />
        <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {categories.map((c) => (
            <Link key={c.slug} href={`/categories/${c.slug}`} className="group">
              <div className="relative aspect-square overflow-hidden rounded-xl bg-muted">
                <Image
                  src={c.image}
                  alt=""
                  fill
                  sizes="(min-width: 1024px) 16vw, (min-width: 640px) 33vw, 50vw"
                  className="object-cover transition-transform duration-700 group-hover:scale-105"
                />
              </div>
              <p className="mt-3 font-medium">{c.name}</p>
              <p className="text-xs text-muted-foreground">{c.count} бараа</p>
            </Link>
          ))}
        </div>
      </section>

      {/* Featured */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6">
        <SectionHeading eyebrow="Шилмэл" title="Онцлох цуглуулга" href="/products" cta="Бүгдийг үзэх" />
        <div className="mt-10 grid grid-cols-2 gap-x-4 gap-y-10 lg:grid-cols-4">
          {featuredProducts.map((p) => (
            <ProductCard key={p.slug} product={p} />
          ))}
        </div>
      </section>

      {/* Promo */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="grid overflow-hidden rounded-3xl bg-secondary md:grid-cols-2">
          <div className="flex flex-col items-start justify-center gap-6 p-8 sm:p-12 lg:p-16">
            <Eyebrow>Баярын бэлэг</Eyebrow>
            <h2 className="font-heading text-5xl leading-none font-medium tracking-tight lg:text-6xl">
              Бэлгийн <em className="font-normal">сонголт</em>
            </h2>
            <p className="max-w-sm text-pretty text-muted-foreground">
              {formatPrice(GIFTS_UNDER_MNT)}-өөс доош үнэтэй, сэтгэлтэй бэлгүүд. Улаанбаатарт {formatPrice(FREE_SHIPPING_UB_MNT)}-өөс
              дээш захиалгыг үнэгүй хүргэнэ.
            </p>
            <Link href={`/products?price=0-${GIFTS_UNDER_MNT}`} className={cn(buttonVariants({ size: "lg" }), "h-12 rounded-full px-7")}>
              {formatPrice(GIFTS_UNDER_MNT)}-өөс доош бэлэг <ArrowRightIcon data-icon="inline-end" />
            </Link>
          </div>
          <div className="relative min-h-72">
            <Image
              src="/images/gift-edit.jpg"
              alt="Шавар аяга, лаа, мериносын ороолттой боосон бэлэг"
              fill
              sizes="(min-width: 768px) 50vw, 100vw"
              className="object-cover"
            />
            <div className="absolute inset-y-0 left-0 hidden w-1/4 bg-linear-to-r from-secondary md:block" />
          </div>
        </div>
      </section>

      {/* AI assistant teaser */}
      <section id="assistant" className="mx-auto grid max-w-7xl scroll-mt-28 items-center gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:gap-20">
        <div className="space-y-8">
          <Eyebrow>Таны AI зөвлөх</Eyebrow>
          <h2 className="font-heading text-4xl leading-[1.05] font-medium tracking-tight text-balance sm:text-5xl">
            Худалдан авалт, <em className="font-normal text-caramel">жаахан</em> тусламжтай.
          </h2>
          <p className="max-w-md text-lg text-pretty text-muted-foreground">
            Юу хайж байгаагаа өөрийнхөөрөө бичээрэй. Зөвлөх бүх цуглуулгаас хайж, зөвхөн нөөцөд байгаа, таны төсөвт
            багтах барааг санал болгоно.
          </p>
          <ul className="space-y-6">
            {AI_FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-full border bg-card">
                  <Icon className="size-5" strokeWidth={1.5} />
                </span>
                <span>
                  <span className="block font-medium">{title}</span>
                  <span className="block text-sm text-muted-foreground">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* Static preview of the chat widget (Phase 8 builds the real one) */}
        <div className="rounded-3xl border bg-card shadow-2xl shadow-primary/10">
          <div className="flex items-center gap-3 border-b px-5 py-4">
            <span className="grid size-10 place-items-center rounded-full bg-primary text-primary-foreground">
              <LogoMark className="size-5" />
            </span>
            <span>
              <span className="block text-sm font-medium">Maison зөвлөх</span>
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className="size-1.5 rounded-full bg-emerald-500" /> Онлайн
              </span>
            </span>
          </div>
          <div className="space-y-4 p-5">
            <p className="ml-auto w-fit max-w-[80%] rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-sm text-primary-foreground">
              Эгчдээ {formatPrice(GIFTS_UNDER_MNT)}-өөс доош бэлэг хэрэгтэй байна. Тэр дулаахан зүйлд дуртай.
            </p>
            <div className="max-w-[92%] space-y-3">
              <p className="w-fit rounded-2xl rounded-bl-md bg-muted px-4 py-2.5 text-sm">
                Гоё санаа! Нөөцөд байгаа, {formatPrice(GIFTS_UNDER_MNT)}-өөс доош хоёр дулаахан сонголт:
              </p>
              <div className="grid grid-cols-2 gap-3">
                {giftPicks.map((p) => (
                  <Link
                    key={p.slug}
                    href={`/products/${p.slug}`}
                    className="group rounded-xl border bg-background p-2 transition-colors hover:border-ring"
                  >
                    <span className="relative block aspect-square overflow-hidden rounded-lg bg-muted">
                      <Image src={p.image} alt="" fill sizes="200px" className="object-cover" />
                    </span>
                    <span className="mt-2 block truncate px-1 text-xs font-medium">{p.name}</span>
                    <span className="flex items-center justify-between px-1 pb-1 text-xs text-muted-foreground">
                      {formatPrice(p.priceMnt)}
                      <ArrowRightIcon className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          </div>
          <div
            aria-hidden
            className="m-3 mt-0 flex items-center gap-3 rounded-full border bg-background py-1.5 pr-1.5 pl-4 text-sm text-muted-foreground"
          >
            Бэлэг, төсөв, хэв маягаа асуугаарай…
            <CameraIcon className="ml-auto size-4" />
            <span className="grid size-8 place-items-center rounded-full bg-primary text-primary-foreground">
              <ArrowUpIcon className="size-4" />
            </span>
          </div>
        </div>
      </section>

      {/* Sample testimonials (see TESTIMONIALS) */}
      {showSamples && (
        <section className="mx-auto max-w-7xl px-4 sm:px-6">
          <SectionHeading eyebrow="Жишээ контент · бодит сэтгэгдэл биш" title="Гэр орныг дулаацуулсан эд зүйлс" />
          <div className="mt-10 grid gap-4 md:grid-cols-3">
          {TESTIMONIALS.map((r) => (
            <figure key={r.name} className="flex flex-col gap-6 rounded-2xl border bg-card p-7">
              <div className="flex gap-0.5" role="img" aria-label="5-аас 5 од">
                {Array.from({ length: 5 }, (_, i) => (
                  <StarIcon key={i} className="size-4 fill-caramel text-caramel" />
                ))}
              </div>
              <blockquote className="font-heading text-xl leading-snug text-pretty">“{r.quote}”</blockquote>
              <figcaption className="mt-auto flex items-center gap-3 text-sm">
                <span className="grid size-10 place-items-center rounded-full bg-secondary font-medium">
                  {r.name[0]}
                </span>
                <span>
                  <span className="block font-medium">{r.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {r.place} · {r.product}
                  </span>
                </span>
              </figcaption>
            </figure>
          ))}
          </div>
        </section>
      )}
    </div>
  );
}
