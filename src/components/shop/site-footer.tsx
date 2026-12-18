import Link from "next/link";
import { Logo, STORE_NAME } from "./logo";

const COLUMNS = [
  {
    title: "Shop",
    links: [
      { href: "/products", label: "Shop all" },
      { href: "/products?sort=newest", label: "New in" },
      { href: "/products?price=0-100", label: "Gifts under $100" },
      { href: "/search/visual", label: "Search with a photo" },
    ],
  },
  {
    title: "Account",
    links: [
      { href: "/account", label: "My account" },
      { href: "/account/orders", label: "Orders" },
      { href: "/wishlist", label: "Wishlist" },
      { href: "/cart", label: "Cart" },
    ],
  },
  {
    title: "Help",
    links: [
      { href: "/legal/shipping-returns", label: "Shipping & returns" },
      { href: "/legal/terms", label: "Terms" },
      { href: "/legal/privacy", label: "Privacy" },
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
            Furniture, ceramics, textiles and knitwear, chosen slowly and made to be lived with.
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
          <p>© 2026 {STORE_NAME}. All rights reserved.</p>
          <p>Secure payments by QPay (Verify.MN) · Үнэ ₮-өөр, НӨАТ багтсан</p>
        </div>
      </div>
    </footer>
  );
}
