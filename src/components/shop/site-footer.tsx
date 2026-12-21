import Link from "next/link";
import { Logo, STORE_NAME } from "./logo";
import { GIFTS_UNDER_MNT } from "@/lib/config";
import { formatPrice } from "@/lib/utils";

const COLUMNS = [
  {
    title: "Дэлгүүр",
    links: [
      { href: "/products", label: "Бүх бараа" },
      { href: "/products?sort=newest", label: "Шинэ" },
      { href: `/products?price=0-${GIFTS_UNDER_MNT}`, label: `${formatPrice(GIFTS_UNDER_MNT)}-өөс доош бэлэг` },
      { href: "/search/visual", label: "Зургаар хайх" },
    ],
  },
  {
    title: "Бүртгэл",
    links: [
      { href: "/account", label: "Миний бүртгэл" },
      { href: "/account/orders", label: "Захиалгууд" },
      { href: "/wishlist", label: "Хадгалсан" },
      { href: "/cart", label: "Сагс" },
    ],
  },
  {
    title: "Тусламж",
    links: [
      { href: "/legal/shipping-returns", label: "Хүргэлт ба буцаалт" },
      { href: "/legal/terms", label: "Үйлчилгээний нөхцөл" },
      { href: "/legal/privacy", label: "Нууцлалын бодлого" },
    ],
  },
];

// `dark` scopes the dark theme tokens to the footer, so it stays espresso in both themes.
export function SiteFooter() {
  return (
    <footer className="dark mt-24 border-t bg-background text-foreground">
      <div className="mx-auto grid max-w-7xl gap-12 px-4 py-16 sm:px-6 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="space-y-4">
          <Logo />
          <p className="max-w-xs text-sm text-muted-foreground">
            Тавилга, шавар эдлэл, нэхмэл, сүлжмэл. Удаан бодож сонгосон, олон жил хэрэглэхээр хийгдсэн.
          </p>
        </div>
        {COLUMNS.map((col) => (
          <nav key={col.title} className="space-y-4 text-sm">
            <p className="font-medium">{col.title}</p>
            <ul className="space-y-2.5 text-muted-foreground">
              {col.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="transition-colors hover:text-foreground">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:justify-between sm:px-6">
          <p>© 2026 {STORE_NAME}. Бүх эрх хуулиар хамгаалагдсан.</p>
          <p>QPay (Verify.MN)-ээр найдвартай төлбөр · Үнэ ₮-өөр, НӨАТ багтсан</p>
        </div>
      </div>
    </footer>
  );
}
