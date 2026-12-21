import { sql, type SQL } from "drizzle-orm";
import {
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgSchema,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// Money is integer tögrög (₮) everywhere (`*Mnt`). Sums can pass 2.1bn ₮, so aggregate with `::bigint`.
// No relative/alias imports here: scripts/seed.ts runs this file with plain Node.

// Neon Auth owns this table (managed Better Auth). Declared only so app tables can reference it; drizzle.config.ts
// limits migrations to the public schema, so we never create or alter it.
export const authUsers = pgSchema("neon_auth").table("user", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  role: text("role"),
});

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });
const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};
const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(", "));

export const PRODUCT_STATUSES = ["draft", "active", "archived"] as const;
export const ORDER_STATUSES = ["pending", "paid", "processing", "shipped", "delivered", "cancelled", "refunded", "partially_refunded"] as const;
export const PAYMENT_STATUSES = ["creating", "open", "paid", "expired", "create_failed", "amount_mismatch", "paid_needs_refund"] as const;
export const SHIPPING_METHODS = ["ub_standard", "ub_express", "rural"] as const;
export const EBARIMT_TYPES = ["citizen", "business"] as const;
export const PAYMENT_EVENT_SOURCES = ["callback", "poll", "cron", "checkout"] as const;
export const RECEIPT_STATUSES = ["pending", "issued", "returned", "failed"] as const;

export type ProductStatus = (typeof PRODUCT_STATUSES)[number];
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export type ShippingMethod = (typeof SHIPPING_METHODS)[number];
export type EbarimtType = (typeof EBARIMT_TYPES)[number];
export type Color = { name: string; hex: string; image?: string };
/** Mongolian address: аймаг/хот → дүүрэг/сум → хороо/баг → дэлгэрэнгүй. */
export type Address = { name: string; phone: string; region: string; district: string; khoroo: string; line1: string };
export type BankLink = { name: string; logo: string; link: string };

export const categories = pgTable("categories", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  imageUrl: text("image_url").notNull(),
  position: integer("position").notNull().default(0),
});

export const products = pgTable(
  "products",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    highlights: text("highlights").array().notNull().default(sql`'{}'`),
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id),
    brand: text("brand").notNull().default(""),
    tags: text("tags").array().notNull().default(sql`'{}'`),
    specs: jsonb("specs").$type<[string, string][]>().notNull().default([]),
    colors: jsonb("colors").$type<Color[]>().notNull().default([]),
    status: text("status").$type<ProductStatus>().notNull().default("draft"),
    position: integer("position").notNull().default(0),
    ratingAvg: real("rating_avg").notNull().default(0),
    ratingCount: integer("rating_count").notNull().default(0),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    // `simple` config: Mongolian has no Postgres stemmer. Fuzzy/partial matches come from pg_trgm on the name.
    searchTsv: tsvector("search_tsv")
      .notNull()
      .generatedAlwaysAs(
        (): SQL =>
          sql`setweight(to_tsvector('simple', ${products.name}), 'A') || setweight(to_tsvector('simple', ${products.brand}), 'C') || setweight(to_tsvector('simple', ${products.description}), 'B')`,
      ),
    ...timestamps,
  },
  (t) => [
    index("products_search_idx").using("gin", t.searchTsv),
    index("products_name_trgm_idx").using("gin", sql`${t.name} gin_trgm_ops`),
    index("products_category_idx").on(t.categoryId),
    check("products_status_check", sql`${t.status} in (${inList(PRODUCT_STATUSES)})`),
  ],
);

export const productVariants = pgTable(
  "product_variants",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    sku: text("sku").notNull().unique(),
    color: text("color"),
    size: text("size"),
    priceMnt: integer("price_mnt").notNull(),
    compareAtMnt: integer("compare_at_mnt"),
    stock: integer("stock").notNull().default(0),
    lowStockThreshold: integer("low_stock_threshold").notNull().default(5),
    position: integer("position").notNull().default(0),
  },
  (t) => [
    index("variants_product_idx").on(t.productId),
    // One variant per colour × size of a product (NULL counts as a value: "no size" twice is a duplicate).
    unique("variants_product_options_unique").on(t.productId, t.color, t.size).nullsNotDistinct(),
    check("variants_stock_check", sql`${t.stock} >= 0`),
    check("variants_price_check", sql`${t.priceMnt} >= 0`),
  ],
);

export const productMedia = pgTable(
  "product_media",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    type: text("type").$type<"image" | "video">().notNull().default("image"),
    url: text("url").notNull(),
    alt: text("alt").notNull().default(""),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("media_product_idx").on(t.productId)],
);

// A guest cart has no user and is found through the httpOnly cart_id cookie.
export const carts = pgTable("carts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .unique()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const cartItems = pgTable(
  "cart_items",
  {
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    variantId: integer("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    qty: integer("qty").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.cartId, t.variantId] }), check("cart_items_qty_check", sql`${t.qty} > 0`)],
);

export const wishlistItems = pgTable(
  "wishlist_items",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.productId] })],
);

// The customer-facing number is `ORD-<id>`; ids start at 1001. Prices include VAT; taxMnt is informational (10/110).
export const orders = pgTable(
  "orders",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity({ startWith: 1001 }),
    userId: uuid("user_id").references(() => authUsers.id, { onDelete: "set null" }),
    email: text("email").notNull(),
    phone: text("phone").notNull().default(""),
    status: text("status").$type<OrderStatus>().notNull().default("pending"),
    subtotalMnt: integer("subtotal_mnt").notNull(),
    shippingMnt: integer("shipping_mnt").notNull().default(0),
    taxMnt: integer("tax_mnt").notNull().default(0),
    discountMnt: integer("discount_mnt").notNull().default(0),
    totalMnt: integer("total_mnt").notNull(),
    refundedMnt: integer("refunded_mnt").notNull().default(0),
    currency: text("currency").notNull().default("mnt"),
    shippingAddress: jsonb("shipping_address").$type<Address>(),
    shippingMethod: text("shipping_method").$type<ShippingMethod>().notNull().default("ub_standard"),
    paymentMethod: text("payment_method"),
    carrier: text("carrier"),
    trackingNumber: text("tracking_number"),
    /** Hash of the priced bag (variant:qty + delivery + total): a repeat submit reuses the open order. */
    cartHash: text("cart_hash"),
    /** Stock is held until this time; after it the order is cancelled and stock returns (late payment: §5.3). */
    holdExpiresAt: timestamp("hold_expires_at", { withTimezone: true }),
    ebarimtType: text("ebarimt_type").$type<EbarimtType>().notNull().default("citizen"),
    ebarimtRegNo: text("ebarimt_reg_no"), // business: 7-digit company register number
    ebarimtConsumerNo: text("ebarimt_consumer_no"), // citizen: optional 8-digit eBarimt consumer number
    confirmationSentAt: timestamp("confirmation_sent_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("orders_user_created_idx").on(t.userId, t.createdAt),
    index("orders_created_idx").on(t.createdAt),
    index("orders_status_hold_idx").on(t.status, t.holdExpiresAt),
    // Two concurrent submits of the same bag can't both open an order.
    uniqueIndex("orders_pending_cart_unique").on(t.userId, t.cartHash).where(sql`${t.status} = 'pending'`),
    check("orders_status_check", sql`${t.status} in (${inList(ORDER_STATUSES)})`),
    check("orders_shipping_method_check", sql`${t.shippingMethod} in (${inList(SHIPPING_METHODS)})`),
    check("orders_ebarimt_type_check", sql`${t.ebarimtType} in (${inList(EBARIMT_TYPES)})`),
    check("orders_money_check", sql`${t.totalMnt} >= 0 and ${t.refundedMnt} >= 0 and ${t.refundedMnt} <= ${t.totalMnt}`),
  ],
);

// Snapshot of what was bought, so later product edits never rewrite order history.
export const orderItems = pgTable(
  "order_items",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: integer("product_id").references(() => products.id, { onDelete: "set null" }),
    variantId: integer("variant_id").references(() => productVariants.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    sku: text("sku").notNull(),
    options: text("options"),
    imageUrl: text("image_url").notNull(),
    unitPriceMnt: integer("unit_price_mnt").notNull(),
    qty: integer("qty").notNull(),
    restockedQty: integer("restocked_qty").notNull().default(0), // put back to stock by refunds; never more than qty
  },
  (t) => [
    index("order_items_order_idx").on(t.orderId),
    index("order_items_product_idx").on(t.productId),
    check("order_items_restocked_check", sql`${t.restockedQty} between 0 and ${t.qty}`),
  ],
);

// Drives the customer timeline and the admin activity log.
export const orderEvents = pgTable(
  "order_events",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    status: text("status").$type<OrderStatus>().notNull(),
    note: text("note"),
    actor: text("actor").notNull().default("System"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("order_events_order_idx").on(t.orderId)],
);

// One Verify.MN QPay invoice per attempt. An invoice belongs to exactly one order and is settled once.
export const payments = pgTable(
  "payments",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id),
    invoiceId: text("invoice_id").unique(), // null while `creating`
    idempotencyKey: text("idempotency_key").notNull().unique(), // order-<id>-<attempt>
    attempt: integer("attempt").notNull().default(1),
    amountMnt: integer("amount_mnt").notNull(),
    status: text("status").$type<PaymentStatus>().notNull().default("creating"),
    qrText: text("qr_text"),
    qrImage: text("qr_image"), // base64 PNG from Verify.MN
    urls: jsonb("urls").$type<BankLink[]>().notNull().default([]),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    error: text("error"),
    ...timestamps,
  },
  (t) => [
    index("payments_order_idx").on(t.orderId),
    index("payments_status_expires_idx").on(t.status, t.expiresAt),
    // At most one live invoice per order.
    uniqueIndex("payments_one_live_per_order").on(t.orderId).where(sql`${t.status} in ('creating', 'open')`),
    check("payments_status_check", sql`${t.status} in (${inList(PAYMENT_STATUSES)})`),
    check("payments_amount_check", sql`${t.amountMnt} between 100 and 100000000`),
  ],
);

// Every callback / poll / cron touch of an invoice. Rows with `error` feed the admin dashboard's failure list.
export const paymentEvents = pgTable(
  "payment_events",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    invoiceId: text("invoice_id"),
    orderId: integer("order_id").references(() => orders.id, { onDelete: "set null" }),
    source: text("source").notNull(),
    type: text("type").notNull(),
    processedAt: timestamp("processed_at", { withTimezone: true }).notNull().defaultNow(),
    error: text("error"),
  },
  (t) => [
    index("payment_events_invoice_idx").on(t.invoiceId),
    index("payment_events_processed_idx").on(t.processedAt),
    check("payment_events_source_check", sql`${t.source} in (${inList(PAYMENT_EVENT_SOURCES)})`),
  ],
);

// Refunds are bank transfers the store makes by hand; this records them. The button never moves money.
export const refunds = pgTable(
  "refunds",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id),
    amountMnt: integer("amount_mnt").notNull(),
    reason: text("reason").notNull(),
    method: text("method").notNull().default("bank_transfer"),
    bankReference: text("bank_reference").notNull().unique(),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("refunds_order_idx").on(t.orderId), check("refunds_amount_check", sql`${t.amountMnt} > 0`)],
);

// eBarimt (VAT receipts) through Verify.MN. lottery/qrData come back only on the first response: stored at once.
export const ebarimtReceipts = pgTable(
  "ebarimt_receipts",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id),
    kind: text("kind").$type<"issue" | "reissue">().notNull().default("issue"),
    idempotencyKey: text("idempotency_key").notNull().unique(), // reused as-is on RESULT_UNKNOWN (≤24 h)
    ddtd: text("ddtd").unique(),
    status: text("status").$type<(typeof RECEIPT_STATUSES)[number]>().notNull().default("pending"),
    amountMnt: integer("amount_mnt").notNull(),
    vatMnt: integer("vat_mnt"),
    lottery: text("lottery"), // absent on business receipts
    qrData: text("qr_data"),
    issuedAt: timestamp("issued_at", { withTimezone: true }),
    returnedAt: timestamp("returned_at", { withTimezone: true }),
    attempts: integer("attempts").notNull().default(0),
    nextRetryAt: timestamp("next_retry_at", { withTimezone: true }),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ebarimt_order_idx").on(t.orderId),
    index("ebarimt_retry_idx").on(t.status, t.nextRetryAt),
    check("ebarimt_status_check", sql`${t.status} in (${inList(RECEIPT_STATUSES)})`),
    check("ebarimt_kind_check", sql`${t.kind} in ('issue', 'reissue')`),
  ],
);

// Operational alerts for the admin (Verify.MN balance/settings, amount mismatch, late payment needing a refund…).
export const adminAlerts = pgTable(
  "admin_alerts",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    code: text("code").notNull(),
    message: text("message").notNull(),
    orderId: integer("order_id").references(() => orders.id, { onDelete: "set null" }),
    emailedAt: timestamp("emailed_at", { withTimezone: true }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("admin_alerts_open_idx").on(t.resolvedAt, t.createdAt), index("admin_alerts_code_idx").on(t.code, t.createdAt)],
);

// author_name is a display snapshot; user_id is null for imported/seeded reviews.
export const reviews = pgTable(
  "reviews",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => authUsers.id, { onDelete: "cascade" }),
    authorName: text("author_name").notNull(),
    rating: integer("rating").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("reviews_user_product_unique").on(t.userId, t.productId),
    index("reviews_product_idx").on(t.productId),
    check("reviews_rating_check", sql`${t.rating} between 1 and 5`),
  ],
);

// Free AI credits per Fingerprint visitor per day. Also reused for per-user rate limits (feature = "rl:<name>").
export const aiUsage = pgTable(
  "ai_usage",
  {
    visitorId: text("visitor_id").notNull(),
    feature: text("feature").notNull(),
    day: date("day").notNull().defaultNow(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.visitorId, t.feature, t.day] })],
);
