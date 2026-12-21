// Client-safe shapes, constants and helpers shared by the storefront, account and admin UIs.
// Money is integer ₮ (VAT included). Data comes from src/server/*; nothing here touches the database.
import type { Address, Color, OrderStatus, ProductStatus } from "@/db/schema";
import { FREE_SHIPPING_UB_MNT, SHIPPING } from "@/lib/config";
import { formatPrice } from "@/lib/utils";

export type { Address, Color, OrderStatus, ProductStatus };

/** Mongolian address, largest unit first: "Улаанбаатар, Сүхбаатар дүүрэг, 1-р хороо" / street + building + door. */
export const addressLines = (a: Address) => [[a.region, a.district, a.khoroo].filter(Boolean).join(", "), a.line1].filter(Boolean);
export const EMPTY_ADDRESS: Address = { name: "", phone: "", region: "", district: "", khoroo: "", line1: "" };

export const LOW_STOCK = 5;
export const FREE_SHIPPING_MNT = FREE_SHIPPING_UB_MNT;
export const STANDARD_SHIPPING_MNT = SHIPPING.ub_standard.mnt;
export const EXPRESS_SHIPPING_MNT = SHIPPING.ub_express.mnt;
/** Listing price filter: [URL value "min-max" in ₮, label]. Shared by the server listing and the client filter form. */
export const PRICE_RANGES = [
  ["0-150000", "150,000₮ хүртэл"],
  ["150000-500000", "150,000₮ – 500,000₮"],
  ["500000-1500000", "500,000₮ – 1,500,000₮"],
  ["1500000-", "1,500,000₮-өөс дээш"],
] as const;

export type Variant = {
  id: number;
  sku: string;
  color?: string;
  size?: string;
  priceMnt: number;
  compareAtMnt?: number;
  stock: number;
  lowStockThreshold: number;
};

export type Product = {
  id: number;
  slug: string;
  name: string;
  category: string; // category slug
  categoryName: string;
  priceMnt: number; // lowest variant price
  compareAtMnt?: number;
  rating: number;
  reviewCount: number;
  image: string;
  gallery: string[];
  video?: string;
  colors?: Color[];
  sizes?: string[];
  soldOutSizes?: string[];
  stock: number; // sum over variants; ≤ LOW_STOCK shows "Only N left"
  isNew?: boolean;
  description: string;
  highlights: string[];
  specs: [label: string, value: string][];
  variants: Variant[];
};

export type AdminProduct = Product & {
  status: ProductStatus;
  updatedAt: string;
  brand: string;
  tags: string[];
  totalStock: number;
  seoTitle?: string;
  seoDescription?: string;
};

export type Category = { id: number; slug: string; name: string; image: string; blurb: string; count: number };
export type Catalog = { products: Product[]; categories: Category[] };

export type CartLine = { slug: string; color?: string; size?: string; qty: number };
export const lineKey = (l: Omit<CartLine, "qty">) => [l.slug, l.color, l.size].join("|");

export type Order = {
  id: string;
  number: string;
  date: string;
  status: OrderStatus;
  items: { slug: string; name: string; image: string; options?: string; unitPriceMnt: number; qty: number }[];
  subtotalMnt: number;
  shippingMnt: number;
  taxMnt: number;
  discountMnt: number;
  totalMnt: number;
  refundedMnt: number;
  carrier?: string;
  trackingNumber?: string;
  events: { status: OrderStatus; at: string; note?: string; actor: string }[];
};

export type AdminOrder = Order & { customer: { name: string; email: string }; shippingAddress: Address; payment: string };

export type InventoryRow = Variant & { productId: number; productSlug: string; productName: string; image: string };

export const orderNumber = (id: number) => `ORD-${id}`;

export const orderStatusLabel: Record<OrderStatus, string> = {
  pending: "Төлбөр хүлээгдэж буй",
  paid: "Төлөгдсөн",
  processing: "Бэлтгэж буй",
  shipped: "Хүргэлтэд гарсан",
  delivered: "Хүргэгдсэн",
  cancelled: "Цуцлагдсан",
  refunded: "Буцаагдсан",
  partially_refunded: "Хэсэгчлэн буцаагдсан",
};

/** Search words: letters and digits only (Cyrillic included), so they are safe inside a tsquery. */
export function searchTerms(q: string) {
  return (q.normalize("NFC").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 8);
}

/** Instant client-side matching for the search box: every word must appear in name, category, description or a color. */
export function searchProducts(q: string, pool: Product[]) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const inName = (p: Product) => words.filter((w) => p.name.toLowerCase().includes(w)).length;
  return pool
    .filter((p) => {
      const text = [p.name, p.categoryName, p.description, ...(p.colors?.map((c) => c.name) ?? [])].join(" ").toLowerCase();
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => inName(b) - inName(a)); // name hits first
}

/** The variant a cart line points at (color/size are undefined for products without that option). */
export const variantOf = (p: Product, l: Omit<CartLine, "qty" | "slug">) =>
  p.variants.find((v) => v.color === l.color && v.size === l.size) ?? p.variants[0];

/** Human-readable activity log for the admin order page, newest first. */
export function activityOf(o: AdminOrder) {
  const msg: Record<OrderStatus, string> = {
    pending: "Checkout started, awaiting payment",
    paid: `Payment of ${formatPrice(o.totalMnt)} captured`,
    processing: "Marked as processing",
    shipped: o.carrier ? `Shipped via ${o.carrier} · ${o.trackingNumber}` : "Marked as shipped",
    delivered: "Delivered",
    cancelled: "Order cancelled, payment voided",
    refunded: `Refunded ${formatPrice(o.refundedMnt)}`,
    partially_refunded: `Refunded ${formatPrice(o.refundedMnt)} (partial)`,
  };
  const rows = o.events.flatMap((e) => {
    const text = msg[e.status];
    const row = { at: e.at, title: orderStatusLabel[e.status], actor: e.actor, text: e.note ? `${text}. ${e.note}` : text };
    return e.status === "paid"
      ? [row, { at: new Date(Date.parse(e.at) + 60_000).toISOString(), title: "Email", actor: "System", text: `Order confirmation sent to ${o.customer.email}` }]
      : [row];
  });
  return rows.reverse();
}
