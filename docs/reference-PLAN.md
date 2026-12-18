# AI-Powered E-Commerce Store: Spec & Implementation Plan

## Context
This is a new, real (launching, live-money) single-store e-commerce app with a premium "minimal luxe" UI and four AI features. The project folder `ai-ecomm-app/` is empty, so this is a greenfield build. The stack is fixed by the user: Next.js + TypeScript, Tailwind + shadcn/ui, Neon (Postgres + Neon Auth), ImageKit, Stripe, and the official `openai` SDK. The interview resolved the decisions below; anything not explicitly chosen is listed under ASSUMPTIONS.

---

## 1. Spec Summary

### Product & users
- **What:** one brand's online store for general lifestyle goods (apparel, accessories, home, tech gifts). Fewer than 500 products at launch, sold in one country and one currency.
- **Users:** shoppers (customer role) and store operators (admin role).
- **Core job:** help shoppers find the right product fast (search, filters, AI assistant, visual search, comparisons) and pay safely. Admins run the catalog, inventory, and orders from one dashboard.

### In scope for v1
Auth (email+password, Google) · catalog with hybrid search, filters, and sort · product pages with an image gallery and video · variants (size/color, each with its own SKU, price, and stock) · guest cart that merges on login · wishlist · Stripe Checkout (Stripe Tax, fixed shipping rates, promotion codes) · stock reservation during checkout · order history with a status timeline and tracking number · admin-initiated full/partial refunds · verified-purchase reviews and ratings · low-stock alerts · admin dashboard (products, media uploads, inventory, orders, sales analytics) · AI shopping assistant (floating, persisted, product cards with add-to-cart) · AI visual search · AI description generator · AI comparisons (/compare) · transactional email · SEO · legal pages.

### Out of scope for v1
Multi-vendor, multi-currency/international, live carrier rates or labels, live carrier tracking, customer self-serve returns, back-in-stock notifications, staff role, guest checkout (the cart works for guests, but paying requires login), third-party analytics or error monitoring (Sentry/PostHog), durable job queue, native apps.

### Core flows
1. **New visitor:** lands on `/` (hero, featured categories, curated products, AI assistant teaser) → browses `/products` or searches → opens a product → picks a variant → adds to cart as a guest.
2. **Checkout:** `/cart` → "Checkout" → login/signup if needed (the guest cart merges) → server reserves stock and creates a Stripe Checkout Session (30-min expiry) → Stripe-hosted payment (address, tax, shipping option, promo code) → `/checkout/success` → webhook marks the order paid → confirmation email.
3. **Returning user:** header shows account, wishlist, and cart count. `/account/orders` lists orders, and each order page shows a timeline (Paid → Processing → Shipped [carrier + tracking link] → Delivered) with an email on each change.
4. **AI assistant:** a logged-in user opens the floating chat and asks for a gift under $100 → the model calls `search_products` → the reply streams text plus product cards (image, price, variant picker, Add to cart). Conversations persist per user.
5. **Visual search:** a camera icon in the search bar opens an upload (≤5MB, resized client-side) → results page of similar products. The image is not stored.
6. **Compare:** a "Compare" toggle on product cards fills a tray (2–4 items) → `/compare?ids=…` shows a spec table plus an AI verdict ("best for…").
7. **Admin:** `/admin` dashboard → create/edit a product (media upload, variants, "Generate description with AI") → manage orders (status, tracking, refund) → act on low-stock alerts.

### Pages & routing (App Router)
| Area | Routes | Access |
|---|---|---|
| Public | `/`, `/products` (search, filters, sort, page in URL params), `/products/[slug]`, `/categories/[slug]`, `/search/visual`, `/compare`, `/cart`, `/auth/sign-in`, `/auth/sign-up`, `/legal/[terms\|privacy\|shipping-returns]` | anyone |
| Customer | `/account`, `/account/orders`, `/account/orders/[id]`, `/wishlist`, `/checkout/success`, `/checkout/cancel` | logged in |
| Admin | `/admin`, `/admin/products`, `/admin/products/new`, `/admin/products/[id]`, `/admin/orders`, `/admin/orders/[id]`, `/admin/inventory` | role = admin |
| API | `/api/auth/[...path]` (Neon Auth), `/api/stripe/webhook`, `/api/chat` (streaming), `/api/imagekit/auth` (admin only) | varies |

`proxy.ts` (Next 16's replacement for middleware) uses `auth.middleware()` for redirects only. Every server action and route handler re-checks access with `requireUser()` / `requireAdmin()`; proxy is not the authorization layer.

### UI
- Minimal luxe: neutral palette, editorial serif display font with a sans body font, large imagery, generous whitespace. Light theme only (dark mode dropped 2026-12-09; the `.dark` tokens remain only to style the espresso footer).
- Mobile-first and fully responsive. The admin area is desktop-first but usable on a tablet.
- Every data view gets a skeleton `loading.tsx`, an `error.tsx` boundary, and a designed empty state (empty cart, no results, no orders, empty chat with suggestion chips).
- shadcn components: Sheet (cart drawer, mobile nav, chat), Dialog, Table (admin, built on TanStack Table), Form (react-hook-form + zod), Sonner toasts, Charts (admin analytics).

### Data model (Drizzle, Postgres)
Money is stored in integer cents. Users live in Neon Auth's `neon_auth.user` table, which already has a `role` column; app tables reference its `id`.

- **categories**: id, slug (unique), name, description, imageUrl, parentId (nullable, one level).
- **products**: id, slug (unique), name, description, highlights text[], categoryId, brand, tags text[], attributes jsonb (material, specs…), status (`draft|active|archived`), ratingAvg, ratingCount, `searchTsv` (generated tsvector), `embedding vector(1536)`, embeddingUpdatedAt, timestamps. Products are archived, never hard-deleted once they've been ordered.
- **product_variants**: id, productId, sku (unique), options jsonb (`{size, color}`), priceCents, compareAtCents, stock int (`CHECK stock >= 0`), lowStockThreshold, position.
- **product_media**: id, productId, variantId (nullable, for color-specific images), type (`image|video`), imagekitFileId, url, width, height, alt, position.
- **carts**: id, userId (unique, nullable), updatedAt. **cart_items**: cartId, variantId, qty; unique(cartId, variantId). A guest cart is identified by an httpOnly `cart_id` cookie.
- **wishlist_items**: userId, productId; unique pair.
- **orders**: id, number (human-readable, unique), userId (`ON DELETE SET NULL`), email, status (`pending|paid|processing|shipped|delivered|cancelled|refunded|partially_refunded`), stripeCheckoutSessionId (unique), stripePaymentIntentId, subtotal/shipping/tax/discount/total/refunded cents, currency, shippingAddress jsonb, carrier, trackingNumber, timestamps.
- **order_items**: orderId, variantId, productId, snapshot fields (name, sku, options, imageUrl), unitPriceCents, qty.
- **order_events**: orderId, status, note, createdAt. These drive the customer timeline and the audit log.
- **reviews**: productId, userId, rating 1–5, title, body, createdAt; unique(userId, productId). Only allowed when the user has a delivered order containing the product.
- **chat_conversations**: id, userId, title, timestamps. **chat_messages**: conversationId, role, content, products jsonb (card snapshots), createdAt.
- **ai_usage**: (visitorId, feature, day) primary key, count. `visitorId` is the Fingerprint visitor ID, verified server-side.
- **ai_comparisons**: key (hash of sorted ids plus their updatedAt) primary key, result jsonb, createdAt.
- **stripe_events**: eventId primary key, type, processedAt, error. Used for webhook idempotency and as a failure log the admin can see.

Indexes: GIN on `searchTsv`, HNSW on `embedding` (cosine), B-tree on foreign keys and on `orders(userId, createdAt)`.

### Architecture
- **Rendering:** Next.js 16 App Router with `cacheComponents`. Catalog reads use `'use cache'` with `cacheTag('products' | 'product:<id>')`. Admin edits and stock changes call `revalidateTag`. Session-dependent UI (cart count, account menu) renders inside Suspense.
- **Mutations:** Server Actions with zod validation for cart, wishlist, reviews, compare, admin CRUD, refunds, and the description generator. Route handlers are used only for auth, the Stripe webhook, chat streaming, and ImageKit auth.
- **State:** server state lives in RSC plus server actions with `useOptimistic` (cart quantity, wishlist heart). URL state holds search, filters, sort, page, and compare ids. Client state holds only the compare tray (localStorage), theme, and the chat UI. No global state library.
- **Background work:** `after()` for embeddings, emails, and low-stock checks. Webhook processing is idempotent by `stripe_events.eventId`. Admin "Reindex embeddings" button re-embeds products where `embeddingUpdatedAt < updatedAt`.

### Integrations: what each service owns
| Service | Owns |
|---|---|
| **Neon Postgres** | All app data, FTS, and pgvector. Branch per preview deploy. |
| **Neon Auth** (`@neon/auth`) | Users, sessions, email+password, Google OAuth, `role`, and verification/reset emails (managed). |
| **ImageKit** (`@imagekit/next`) | Product image/video storage, transforms, and delivery. Signed direct browser upload (images ≤10MB, video ≤100MB); `<Image>`/`<Video>` components. |
| **Stripe** | Hosted Checkout, Stripe Tax, shipping rates, promotion codes, refunds, payment receipts. |
| **OpenAI** (`openai`, Responses API) | Chat with tool calling (streamed), vision for visual search, structured outputs (descriptions, comparisons), embeddings. |
| **Resend + React Email** | Order confirmation, shipped (with tracking), delivered, refund issued, low-stock alert to admins. |
| **Vercel** | Hosting, preview deploys, runtime logs. |

### Key mechanics
- **Checkout and stock reservation:** in one transaction, re-price the cart from the DB (never trust client prices) and run `UPDATE variants SET stock = stock - qty WHERE id = ? AND stock >= qty` for every line; if any line fails, roll back and show "only N left". Then insert a `pending` order with its items and create a Checkout Session (`price_data` from the DB, `automatic_tax`, `shipping_options`, `allow_promotion_codes`, `expires_at = now + 30m`, `metadata.orderId`, card/wallet payment methods only).
  - `checkout.session.completed` → order becomes `paid`; totals and address are copied from the session; the cart is cleared; the confirmation email goes out.
  - `checkout.session.expired` → order becomes `cancelled` and its stock is restored.
- **Refunds:** the admin enters an amount → `stripe.refunds.create` (with an idempotency key) → `refundedCents` and status are updated, plus an optional per-line restock. A `charge.refunded` webhook keeps refunds issued from the Stripe dashboard in sync.
- **Cart merge:** done lazily in `getCart()`. When a logged-in user still has a `cart_id` cookie, the guest cart's items are merged into theirs (quantities summed and capped at stock) and the cookie is deleted. No auth hook is needed.
- **Hybrid search:** one SQL query combines FTS `ts_rank` and pgvector cosine similarity with reciprocal-rank fusion, filtered by category, price, size/color options, rating, and in-stock. Results are paginated.
- **Embedding text:** name + category + brand + description + highlights + attributes + tags + price band. It is regenerated in `after()` on product save.
- **Assistant:** `/api/chat` runs a Responses API stream loop with tools `search_products({query, minPrice, maxPrice, category})` and `get_products({ids})`. The handler streams NDJSON events (`{type:'text',delta}`, `{type:'products',items}`, `{type:'done'}`), and the client reads them with `fetch` + `ReadableStream`. The model cannot mutate the cart; Add to cart is a normal server action on the card. Messages are persisted on completion, and the last N messages are sent as context.
- **Visual search:** a server action receives the downscaled image (base64) → a vision model returns structured attributes (category, colors, style, material, a short description) → that text is embedded and run through the same hybrid search (vector-weighted).
- **Description generator:** the admin clicks Generate → structured output (description, highlights, SEO meta description) built from the name, attributes, and optionally the first image → fills the form for the admin to edit before saving.
- **Compare:** the spec table comes straight from DB attributes and variants. The AI verdict comes from structured output, cached in `ai_comparisons`.
- **AI quotas:** a single atomic statement, `INSERT … ON CONFLICT DO UPDATE SET count = count + 1 WHERE ai_usage.count < $limit RETURNING count`, where no row returned means the limit is reached. Limits per Fingerprint visitor per day: chat 50, visual 20, compare 30. Admins are exempt. An OpenAI monthly budget cap is also set in the OpenAI dashboard.

### SEO
`generateMetadata` on home, category, and product pages (Open Graph image from an ImageKit transform). JSON-LD `Product` on product pages (price, availability, aggregateRating). `sitemap.ts` covers active products and categories. `robots.ts` disallows `/admin`, `/account`, `/api`, `/checkout`, and `/search/visual`. Supported browsers: the last two versions of evergreen browsers.

### Security
- Secrets live in server-only modules (`import 'server-only'`), with env vars validated by zod at boot.
- Inputs are validated with zod.
- Stripe webhook signatures are verified.
- The ImageKit auth route is admin-only.
- Every query that touches orders, wishlist, or chat checks ownership.
- Reviews require a verified purchase.
- AI endpoints are login-only and quota-limited per Fingerprint visitor ID. Fingerprint Bot Detection blocks bots: only `bot: "not_detected"` events get through.
- Account deletion uses Neon Auth's `deleteUser`. The user's cart, wishlist, chats, reviews, and usage rows are deleted; orders are kept with `userId = null` for accounting.

### Observability (per decision: admin-only)
- Admin dashboard: revenue by day (30/90 days), order count, AOV, top products, low stock, recent orders, and webhook failures (from `stripe_events.error`).
- Plus Vercel runtime logs. No third-party tools.

---

## 2. Implementation Plan (phased)

**Phase 0: Scaffold**
- `npx create-next-app@latest` (TS, Tailwind, ESLint, App Router, `src/`), then `npx shadcn@latest init`.
- Install `drizzle-orm`, `drizzle-kit`, `@neondatabase/serverless`, `@neon/auth`, `@imagekit/next`, `stripe`, `openai`, `resend`, `@react-email/components`, `zod`, `react-hook-form`, `next-themes`.
- Add `src/lib/env.ts` (zod) and `.env.example`.
- Enable `cacheComponents` in `next.config.ts`. Add the theme provider and base layout (header, footer, mobile nav).

**Phase 1: Data**
- `src/db/schema.ts` (all tables above) and `src/db/index.ts`.
- First migration enables `vector`; generated `searchTsv`; indexes.
- `scripts/seed.ts`: ~8 categories and ~40 products with variants, plus images uploaded to ImageKit.

**Phase 2: Auth**
- `src/lib/auth/server.ts` (`createNeonAuth`) and `src/lib/auth/client.ts`.
- `app/api/auth/[...path]/route.ts` and `proxy.ts`.
- Sign-in and sign-up pages (email+password, Google).
- `requireUser`/`requireAdmin` helpers. Promote the first admin with `auth.admin.setRole` or SQL.
- `/account` page with delete account.

**Phase 3: Catalog**
- `/products` (URL-driven filters, FTS search first), `/categories/[slug]`.
- `/products/[slug]`: gallery, ImageKit video, variant picker, stock badge, related products.
- Home page.

**Phase 4: Cart & wishlist**
- Guest cookie cart, lazy merge, cart drawer + `/cart`, optimistic quantity updates.
- Wishlist (login required).

**Phase 5: Checkout & orders**
- Stripe Checkout with reservation.
- `/api/stripe/webhook`: completed, expired, and refunded events, idempotent.
- Success and cancel pages, order history, timeline.
- React Email templates and Resend.

**Phase 6: Admin**
- Product CRUD (variants editor, ImageKit uploads with reordering, archive).
- Inventory view with low-stock alerts.
- Order management (status, tracking, refunds).
- Analytics dashboard (shadcn charts) and webhook failure list.

**Phase 7: Reviews**
- Verified-purchase review form, rating aggregates, rating filter and sort.

**Phase 8: AI**
- `src/lib/openai.ts`: client plus model ID constants in one place.
- Embeddings pipeline and admin reindex; switch search to hybrid.
- Description generator.
- Compare tray and `/compare`.
- Visual search.
- Assistant: route, tool loop, NDJSON stream, chat widget, persistence.
- `ai_usage` quotas.

**Phase 9: Launch hardening**
- SEO (metadata, JSON-LD, sitemap, robots) and legal pages.
- Polish loading, empty, and error states.
- Tests and CI.
- Production checklist: Stripe live keys and webhook endpoint, Stripe Tax registration, Resend domain DNS, Google OAuth production credentials, Neon Auth trusted domain, OpenAI budget cap.

### Folder layout (kept flat)
```
src/app/(shop)/…   src/app/admin/…   src/app/api/…
src/db/schema.ts   src/db/index.ts
src/lib/{env,auth/*,stripe,openai,imagekit,email}.ts
src/server/{catalog,cart,orders,admin,ai}.ts   (server actions + queries)
src/components/{ui (shadcn),shop,admin,chat}/
src/emails/*.tsx   scripts/seed.ts   proxy.ts
```

---

## 3. Verification
- **Unit (Vitest):** price/total computation, quota statement, cart merge, embedding-text builder, NDJSON stream parser.
- **DB integration (Vitest against a Neon test branch):** concurrent reservations of the last unit (exactly one succeeds), expiry restores stock, the same webhook event delivered twice applies once, a refund updates totals.
- **E2E (Playwright):** browse → add to cart as guest → sign up (cart merges) → Stripe test checkout (card 4242…) → webhook (Stripe CLI `stripe listen` locally) → order visible in `/account/orders` → admin marks it shipped → timeline updates.
- **Manual AI checks:** "gift for my sister under $100" returns only in-stock products under $100, and Add to cart works from the card. A photo of a sweater returns knitwear. A description is generated for a product. The /compare verdict renders and is cached on the second load.
- **CI (GitHub Actions on PRs):** `tsc --noEmit`, lint, Vitest. Vercel preview deploys with a Neon branch for each one.
- **Definition of done:** all of the above pass; Lighthouse ≥ 90 on the home and product pages (mobile); the production checklist is complete.

---

## 4. ASSUMPTIONS
1. **Package manager:** npm. **Next.js:** latest stable (16.x), confirmed at scaffold time via `create-next-app@latest`.
2. **Country/currency:** US / USD. Shipping options: Standard $5.99 (free over $75) and Express $14.99. All of these are constants that are easy to change.
3. **Checkout UI:** Stripe-hosted Checkout, not embedded Elements. It's the fastest path to Tax, promo codes, and address collection.
4. **Auth emails:** sent by Neon Auth's managed email. Resend handles only commerce emails. Verify that Neon Auth's sender and branding are acceptable for production; if not, configure custom SMTP in Neon Auth.
5. **Roles:** use Neon Auth's built-in `user.role` (`admin` vs default `user`). There is no separate profiles table.
6. **OpenAI models:** a current GPT model for chat, vision, and structured outputs, and `text-embedding-3-small` (1536 dimensions) for embeddings. Exact IDs are verified on OpenAI's models page at implementation time and kept in one constants file.
7. **Visual search images:** not stored; processed in memory only. The privacy policy states this.
8. **Categories:** one level of nesting. Variant options are limited to size and color.
9. **Reviews:** publish immediately, with admin delete only (no pre-moderation queue).
10. **Low-stock alerts:** an email goes to all admins when a variant crosses its threshold (default 5), sent once per crossing.
11. **Order numbers:** formatted as `ORD-` plus a sequence number.
12. **Chat context:** the last 20 messages. Chat history is kept until the user deletes it or their account.

## 5. OPEN RISKS
- **No error monitoring:** webhook or email failures surface only in the admin's webhook-failure list and in Vercel logs. That is risky for a store taking real money; adding Sentry later is a one-hour change.
- **`after()` has no retries:** a failed embedding or email is not retried automatically. The reindex button covers embeddings, but a lost confirmation email can't be resent from the app. Mitigation: a "Resend confirmation" button on the admin order page.
- **Hand-rolled AI streaming** (no AI SDK) means more code to own: the tool loop, the stream protocol, and abort/error handling. Model or tool-call API changes land on us.
- **Visual search accuracy:** matching attributes rather than pixels means "similar style" works well, but exact visual look-alikes won't. Set expectations in the UI copy.
- **Neon Auth maturity:** a managed Better Auth with a fast-moving API (a `role` field typed as `any` in examples). Pin versions. Foreign keys across schemas to `neon_auth.user` need verifying with Drizzle.
- **Cache vs stock freshness:** cached product pages could show stale stock. Stock changes must call `revalidateTag`, and checkout always re-validates stock regardless.
- **Legal/compliance:** a real store needs terms, privacy, a refund policy, and Stripe Tax registration in the jurisdictions where you have nexus. These are business and legal tasks, not code.
- **AI cost:** quotas cap it per user, but sign-ups are free. Consider requiring email verification before AI features unlock.
