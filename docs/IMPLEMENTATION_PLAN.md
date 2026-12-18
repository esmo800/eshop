# Maison — Implementation Plan (v1)

Огноо: 2026-12-18 · Эх репо: `burakorkmez/ai-ecomm-app` @ `ecfd9b2` (2026-12-14) · Үндэслэл: батлагдсан Spec Summary (`~/.claude/plans/…`)

---

## 0. Документаас шалгасан баримт (2026-12-18)

### Verify.MN (OpenAPI `1.42.0`, хэвээр)
Prompt-д байсан зүйл бүр батлагдсан. Дараах **шинэ** зүйлс нэмэгдлээ:

| Сэдэв | Баримт | Нөлөө |
|---|---|---|
| Нэмэлт алдааны кодууд | 403 `SERVICE_DISABLED`, `BRAND_PENDING`, `RESTRICTED`; 409 `BRAND_NOT_SET`; 423 `ACCOUNT_FROZEN`; 429 `RATE_LIMITED`; 500 `INTERNAL_ERROR`; 503 `UNAVAILABLE`, `QUEUE_UNAVAILABLE` | Эдгээр нь тохиргооны алдаа (admin alert) эсвэл түр зуурын алдаа (retry) гэсэн 2 бүлгийн аль нэгэнд орно (§5.2) |
| Алдааны body | `{ statusCode, message, code }`. Логик зөвхөн `code`-оор салаална | — |
| Үлдэгдэл шалгах API | **Байхгүй** | Анхааруулга зөвхөн 402 `INSUFFICIENT_BALANCE` алдаа ирэхэд өгнө. Dashboard-д "сүүлийн 402 алдаа" гэж харуулна |
| Callback-ийн IP | 2 тогтмол IP-ээс ирнэ (console-д жагсаасан) | Гарын үсгийг заавал шалгана; IP шүүлт нэмэлт, шаардлагагүй |
| Retry-After header | Баримтжуулаагүй | Retry-ийн хоцролтыг өөрсдөө тооцно (backoff) |
| eBarimt Idempotency-Key | 24 цаг replay хийнэ, дараа нь 422 | RESULT_UNKNOWN retry-г 24 цагийн дотор хийнэ. Хугацаа өнгөрвөл admin гараар шийднэ |
| eBarimt `amount` | `multipleOf 0.01`, мөрүүдийн нийлбэр нь amount-тай тэнцүү байх ёстой | Бид бүхэл ₮ илгээдэг тул асуудалгүй |
| `lottery` талбар | Байгууллагын баримтад ирэхгүй | Талбарыг nullable болгоно |
| Бүртгэлийн бонус | 5,000₮ | Бодит 100₮-ийн туршилтад хүрэлцэнэ |
| QPay-ийн 1% шимтгэл | 2% төлөвлөгөөнд мөн хамаарна: данс руу 98% орж, үлдэгдэлд +0.6% нэмэгдэнэ | CSV-ийн хураамжийн баганыг үүгээр тооцно |

### Vercel Pro
- Cron минут тутам ажиллаж чадна, нарийвчлал 1 минут. `Authorization: Bearer <CRON_SECRET>` header-ээр хамгаална.
- **Шийдвэр:** reconcile cron `*/2 * * * *` (2 минут тутам) ажиллана. 30 минутын hold хамгийн ихдээ ~2 минут хоцорч суллагдана.

### Хэрэгжүүлэх үед шалгах зүйлс
- Next 16.5.1: `node_modules/next/dist/docs/`.
- `@neon/auth` 0.8.
- OpenAI-ийн модель ID `gpt-6.2-sol` байгаа эсэх.
- Literata фонтын кирилл subset.

---

## 1. Репогоос юуг хэрхэн авах вэ

Репо цэвэр, бүтэц нь тодорхой. Стратеги: **репог үндэс болгон хуулж**, доорх өөрчлөлтүүдийг хийнэ.

**Устгана:** `stripe` package, `src/lib/stripe.ts`, `src/app/api/stripe/`, `hello.ts`, `neon.ts`, `.claude/`, `stripe:listen` script.

**Хэвээр (бичвэрийг монгол болгоно):** `components/ui/*`, shop/account/admin компонентуудын UI, `hero-scroll`, `hls-video`, `store.tsx`, `session-store.tsx`, catalog, reviews, `api/chat`, ImageKit, Fingerprint.

**Өөрчлөх гол цэгүүд:**

| Репогийн файл | Одоогийн байдал | v1 |
|---|---|---|
| `src/server/cart.ts` → `startCheckout` | Stripe session үүсгэдэг; low-stock alert hold дээр өдөөгддөг | `src/server/checkout.ts`-д шилжинэ: хаяг, хүргэлт, eBarimt авна; Verify нэхэмжлэх үүсгэнэ. Low-stock alert зөвхөн **paid** болоход өдөөгдөнө |
| `src/server/checkout.ts` | `markPaid(session)`, `releaseOrder`, `syncRefund` | `src/server/payments.ts`: `settleInvoice(invoiceId, source)` нь callback, poll, cron гурвын нэгдсэн цэг. Мөн `releaseOrder`, `lateReclaim` |
| `src/server/admin.ts` → `updateOrder` | Ямар ч статус руу шилждэг (paid ч гэсэн) | State machine (§4.2) нэмнэ; цуцлахад нөөц сэргээнэ |
| `src/server/admin.ts` → `refundOrder` | `stripe.refunds.create` дууддаг | Гар шилжүүлгийн бүртгэл (§5.5) болгоно |
| `resendConfirmation` | Илгээсэн эсэхээс үл хамааран event бичдэг | Resend амжилттай хариу ирсний дараа л event бичнэ |
| `src/lib/env.ts` | Stripe-ийн env | Verify env + `EBARIMT_ENABLED`, `CRON_SECRET`, `VERIFY_MN_MODE` (production-д `mock` бол boot fail) |
| `src/lib/catalog.ts` | `*_CENTS` тогтмолууд, `formatPrice` USD-ээр | `src/lib/config.ts`: хүргэлт, үнэгүй хүргэлтийн босго, gift босго, hold, QPay-ийн хувь. `formatPrice` → `12,000₮` |
| `schema.ts` | `*Cents`, USD хаяг, `stripe_events` | §3 |
| `account/orders` | Төлөгдөөгүй оролдлогуудыг нуудаг | `pending` төлөвтэй, hold дуусаагүй захиалгад "Төлбөр үргэлжлүүлэх" товч харуулна |
| Legal `privacy` | "Устгуулахын тулд имэйл бичнэ үү" гэдэг | UI-д байгаа устгах товчтой нийцүүлнэ |
| Fonts | Newsreader | Literata (`subsets: ["latin","cyrillic"]`, italic, `axes: ["opsz"]`) |

---

## 2. Хавтасны бүтэц (prompt §9 + шинэ файлууд)

```
src/lib/verifymn/{client.ts, mock.ts, signature.ts, errors.ts}   # server-only
src/lib/config.ts   src/lib/address-data.ts (21 аймаг + 9 дүүрэг)
src/server/{catalog,cart,checkout,payments,ebarimt,orders,admin,reviews,account,finance}.ts
src/app/(shop)/checkout/page.tsx                 # хаяг, хүргэлт, eBarimt
src/app/(shop)/checkout/pay/[orderId]/page.tsx   # QR, deeplink, countdown
src/app/api/verify/qpay/callback/route.ts
src/app/api/payments/[orderId]/status/route.ts
src/app/api/cron/reconcile/route.ts
src/app/admin/finance/route.ts (CSV)   vercel.json (cron)
tests/{unit,integration,e2e}/
```

---

## 3. Schema-ийн өөрчлөлт (prompt §8 дээр нэмэгдэх нь)

- **Мөнгө:** `*Cents` → `*Mnt` (integer). Нийлбэрийг `sum(...)::bigint` болгоно. `currency` анхдагч `'mnt'`.
- **`Address`** = `{ name, phone, region (аймаг/хот), district (дүүрэг/сум), khoroo, line1 }`.
- **`orders` дээр нэмэгдэх талбарууд:**
  - `phone`, `shippingMethod` (`ub_standard|ub_express|rural`)
  - `cartHash`, `holdExpiresAt`
  - `ebarimtType` (`citizen|business`), `ebarimtRegNo?`, `ebarimtConsumerNo?`
  - `confirmationSentAt?` — илгээлт бүтэлгүйтвэл cron дахин оролдоно
- **`orders` дээрх индекс:** `unique (userId, cartHash) where status='pending'` — давхар захиалгаас хамгаална (§5.4).
- **`payments`:** prompt-д заасан талбарууд. Нэмэлтээр `attempt int`, `createdAt`.
  - Индекс: `unique (orderId) where status in ('creating','open')`, мөн `index (status, expiresAt)`.
- **`payment_events`:** `id`, `invoiceId`, `source`, `type`, `processedAt`, `error`. Dashboard-д `error is not null` мөрүүдийг харуулна.
- **`refunds`:** prompt-д заасан талбарууд. `bankReference` unique.
- **`ebarimt_receipts`:**
  - Prompt-д заасан талбарууд. `lottery`, `qrData` nullable.
  - Нэмэлт `kind` (`issue|reissue`), `returnedAt?`, `attempts`, `nextRetryAt`.
- **`admin_alerts`:** `id`, `code`, `message`, `createdAt`, `resolvedAt`. Dashboard-д харуулна. Ижил `code`-той alert 1 цагт нэг л удаа имэйлээр очно.
- **`stripe_events` устгана.**
- **Хайлт:**
  - `searchTsv` → `to_tsvector('simple', …)`.
  - `create extension pg_trgm` + `gin (name gin_trgm_ops)`.
- **Migration:** репогийн `0000_init.sql`-ийг хуулахгүй. Шинэ schema-аас `drizzle-kit generate`-ээр цэвэр `0000` гаргана (production өгөгдөл байхгүй).

---

## 4. State machine-ууд

### 4.1 Payment (`payments.status`)
```
creating ──201──▶ open ──GET=PAID & amount ok──▶ paid
   │                 │──GET=PAID & amount≠──▶ amount_mismatch (alert)
   │                 │──GET=EXPIRED──▶ expired
   └─эцсийн алдаа─▶ create_failed
open/expired + захиалга cancelled + хожуу PAID ──нөөц авч чадахгүй──▶ paid_needs_refund
```

### 4.2 Order (`orders.status`)

| Хаанаас | Хаашаа | Хэн / яаж |
|---|---|---|
| pending | paid | Зөвхөн `settleInvoice` |
| pending | cancelled | Hold дууссан, хэрэглэгч цуцалсан, эсвэл create_failed → нөөц сэргэнэ |
| cancelled | paid | Зөвхөн `settleInvoice`-ийн хожуу төлбөрийн замаар, нөөцийг атомаар дахин авна |
| paid | processing → shipped → delivered | Admin (дарааллаар, алгасахгүй). shipped/delivered үед имэйл явна |
| paid · processing · shipped · delivered | refunded / partially_refunded | Зөвхөн Refund dialog-оор |
| — | бусад бүх шилжилт | **Татгалзана** |

- `paid` төлөвтэй захиалгыг "цуцлах" = бүрэн буцаалт + restock → `refunded`. Тусдаа cancel үйлдэл байхгүй.
- Admin UI нь зөвхөн тухайн төлөвөөс зөвшөөрөгдсөн дараагийн алхмуудыг харуулна. Сервер ч мөн адил шалгана.

---

## 5. Төлбөрийн урсгалын дэлгэрэнгүй

### 5.1 `startCheckout(input)` (server action, `/checkout`)

1. **Шалгалт:** `requireUser`, zod (хаяг, утас `^\d{8}$`, хүргэлт, eBarimt), rate limit (хэрэглэгч бүрд 5 удаа/мин, `ai_usage` маягийн хүснэгтээр).
2. **Дүн тооцох:** сагсыг DB-ээс уншаад:
   - `subtotal` + `shipping(region, method, subtotal)` = `total`
   - `tax = round(total*10/110)`
   - `total` 100–100,000,000₮-ийн хооронд байх ёстой
   - `cartHash = sha256(sorted variantId:qty + shippingMethod + total)`
3. **Давхар захиалга шалгах:** ижил `cartHash`-тай, `holdExpiresAt > now` бүхий pending захиалга байвал шинээр үүсгэхгүй, тэр захиалгын pay хуудас руу буцаана.
   - Хэрэглэгчийн бусад pending захиалга (сагс өөрчлөгдсөн) → `releaseOrder`.
4. **Transaction:**
   - Нөөц хасна: `UPDATE … stock >= qty`
   - Захиалга үүсгэнэ: `holdExpiresAt = now + 30m`
   - items, event
   - `payments(creating, key='order-<id>-1')`
   - Unique index зөрчигдвөл → өмнөх захиалга руу шилжүүлнэ.
5. **Transaction-ий гадна:** `createInvoice`
   - Timeout 8 секунд.
   - Түр зуурын алдаа гарвал (timeout, 5xx, 424 THIRD_PARTY, 409 IN_PROGRESS, 429, 503) ижил key, ижил body-оор хамгийн ихдээ 3 удаа дахин оролдоно (0.5, 1.5, 4 секунд).
   - **Амжилттай** → `open` → pay хуудас руу redirect.
   - **Тохиргооны алдаа** (402, 403*, 409 SETTINGS/BRAND, 423) → `create_failed` + `releaseOrder` + `admin_alerts` + имэйл. Хэрэглэгчид "Төлбөрийн систем түр ажиллахгүй байна" гэж харуулна.
   - **422 CONFLICT** → `create_failed`, алдааг бүртгэнэ.
   - **Түр зуурын алдаа 3 оролдлогын дараа ч үргэлжилбэл** → `payments.status` нь `creating` хэвээр үлдэнэ. Хэрэглэгчид "Дахин оролдох" товч харуулна. Cron ижил key-гээр нэхэмжлэх үүсгэхийг үргэлжлүүлэн оролдоно; hold дуусвал суллана.

### 5.2 Verify client (`src/lib/verifymn/client.ts`)

- `fetch` дээр суурилсан, `server-only`.
- Функцууд: `createInvoice`, `getInvoice`, `issueReceipt`, `returnReceipt`.
- Үр дүн нь `{ ok, data } | { ok:false, kind:'transient'|'config'|'client', code, status }` хэлбэртэй.
- `VERIFY_MN_MODE=mock` үед `mock.ts` ажиллана: санах ой эсвэл DB дээрх хуурамч нэхэмжлэх. Dev-д "Төлсөнд тооцох" товч гарч, гарын үсэгтэй callback өөр рүүгээ илгээнэ. Тест мөн энэ горимыг ашиглана.

### 5.3 `settleInvoice(invoiceId, source)`

Callback, polling, cron гурвын нэгдсэн цэг. Idempotent.

1. `getInvoice` дуудна.
2. `PAID` ба `amount = payment.amountMnt` бол нэг transaction-д:
   - `payments`: `open` → `paid` (`WHERE status='open'`, эсвэл захиалга cancelled үед `expired` → `paid`).
   - **Захиалга pending:** `UPDATE orders … WHERE status='pending'` → `paid` + event + сагсны мөрүүдийг цэвэрлэнэ.
   - **Захиалга cancelled:** бүх мөрийн нөөцийг дахин авахыг оролдоно.
     - Бүгдийг авч чадвал → `paid`.
     - Чадахгүй бол → rollback, payment `paid_needs_refund`, alert.
   - `UPDATE` 0 мөр өөрчилбөл → өмнө нь боловсруулагдсан, юу ч хийхгүй.
3. Дүн зөрвөл → `amount_mismatch` + alert. Захиалга paid болохгүй.
4. **Transaction-ий дараа (`after()`):**
   - confirmation имэйл (`confirmationSentAt`-ийг тэмдэглэнэ)
   - eBarimt (идэвхтэй бол)
   - low-stock alert
   - `updateTag('products')`
5. `payment_events`-д `source`, `type`, `error`-ийг бичнэ.

### 5.4 Endpoint-ууд

**Callback `GET /api/verify/qpay/callback`**
- `new URL(req.url)`-аас `pathname + search`-ийг raw хэлбэрээр авна (decode хийхгүй).
- `x-verify-signature`-ийг задалж, `|now − t| ≤ 300` эсэхийг шалгана.
- HMAC-ийг current болон previous secret-ээр `timingSafeEqual` ашиглан тулгана. Таарахгүй бол 401.
- `invoiceId` нь `?order=`-той DB дээр таарах ёстой, таарахгүй бол 404.
- `settleInvoice`-ийг `Promise.race(2.5s)`-тэй дуудна. Амжилттай бол 200; шалгаж чадаагүй эсвэл timeout бол 503 (Verify дахин илгээнэ).
- Log-д зөвхөн `invoiceId`, `t`, үр дүн бичнэ.

**Status `GET /api/payments/[orderId]/status`**
- `requireUser` + эзэмшил шалгана. Rate limit 30/мин.
- `payments.lastCheckedAt < now−3s` бол `settleInvoice(source='poll')` дуудна. Үгүй бол DB-ийн утгыг буцаана.
- Хариу: `{ status, expiresAt, holdExpiresAt }`.

**Cron `GET /api/cron/reconcile`** (Bearer `CRON_SECRET`, `*/2`)
1. `open` төлбөрүүдийг `settleInvoice` дуудаж шалгана. `expiresAt` өнгөрсөн бол сүүлчийн GET-ийн дараа `expired` болгоно.
2. `creating` төлбөрүүдэд ижил key-гээр нэхэмжлэх үүсгэхийг дахин оролдоно.
3. Hold дууссан pending захиалгуудыг `releaseOrder` хийнэ (нэхэмжлэх 24 цаг хянагдсаар).
4. Илгээгдээгүй confirmation имэйлүүд.
5. `nextRetryAt` болсон eBarimt.
6. Нэг удаагийн ажиллагаа ≤ 50 нэхэмжлэх, хугацаа ≤ 50 секунд.

**Lazy hold release:** pay хуудас болон `/account/orders` нээгдэх бүрд тухайн хэрэглэгчийн дууссан hold-ийг суллана.

### 5.5 Буцаалт (`refundOrder`)
- Dialog дээр "⚠ Энэ товч мөнгө шилжүүлэхгүй. Эхлээд банкаар шилжүүлээд, гүйлгээний дугаарыг оруулна уу" гэсэн анхааруулга байна.
- Талбарууд: дүн, `bankReference` (unique), шалтгаан, restock хийх мөрүүд.
- **Transaction:**
  - `SELECT … FOR UPDATE` → `amount ≤ total − refunded` эсэхийг шалгана.
  - `refunds` мөр нэмнэ.
  - `refundedMnt` болон статусыг шинэчилнэ: refunded эсвэл partially_refunded.
  - Restock + event.
- **Дараа нь:**
  - Хэрэглэгчид имэйл.
  - eBarimt олгосон бол буцаана (`DELETE`).
  - Хэсэгчилсэн буцаалт бол үлдсэн дүнгээр шинэ key-ээр `reissue` хийнэ.
- `paid_needs_refund` төлбөрийн хувьд ижил dialog ашиглана, захиалга `refunded` болно.

### 5.6 eBarimt
- `EBARIMT_ENABLED=false` үед огт дуудахгүй. Имэйлд "НӨАТ-ын баримтыг дараа олгоно" гэж бичнэ.
- Асаалттай үед:
  - Key `ebarimt-<orderId>-<n>`.
  - Items = захиалгын мөрүүд + хүргэлтийн мөр (нийлбэр = total).
  - `paymentCode: BANK_TRANSFER_QPAY`.
  - Хариуг (lottery, qrData) **шууд хадгална**.
  - RESULT_UNKNOWN / THIRD_PARTY → ижил key-гээр `nextRetryAt = +5, 15, 60 мин…`, 24 цагийн дотор. 24 цаг өнгөрвөл alert.
- **ASSUMPTION 2-ын шийдвэр (санал):** асаахаас өмнөх paid захиалгуудад автоматаар олгохгүй. Admin захиалгын хуудсан дээрх "eBarimt олгох" товчоор гараар олгоно.

### 5.7 Санхүүгийн CSV `/admin/finance?from&to`
- `requireAdmin`. UTF-8 BOM-той (Excel кирилл үсгийг зөв харуулна).
- Баганууд: захиалга, огноо, invoiceId, дүн, QPay шимтгэл (2% — тохиргооноос), дансанд орох (98%), Verify-ийн урамшуулал (+0.6%), буцаалт, bankReference, ddtd, eBarimt-ийн төлөв.

---

## 6. Үе шатууд (prompt §13)

| Үе | Гол ажил | Шалгуур |
|---|---|---|
| 0 | Репог хуулж Stripe-ийг устгана. env, config, Literata, монгол `formatPrice`, `vercel.json`, Vitest/Playwright тохиргоо | `npm run build`, `lint`, `tsc --noEmit` цэвэр |
| 1 | Schema (§3), migration, seed (монгол бичвэр, ₮, тогтмол random seed, `--reset`, production хамгаалалт) | Seed-ийг хоёр удаа ажиллуулахад DB-ийн hash ижил |
| 2 | Auth, proxy, `requireUser/Admin`, `?next=` зөвхөн дотоод path | Тест: user `/admin`, бусдын `/account/orders/[id]`, `/api/payments/[id]/status` руу орвол 404/redirect |
| 3 | Catalog, `simple`+trgm хайлт, нүүр, жагсаалт, барааны хуудас, SEO metadata | Filter URL-ээр сэргэнэ (Playwright) |
| 4 | Сагс, wishlist, compare | Зочны сагс нэвтрэхэд нэгтгэгдэнэ (integration) |
| 5 | Checkout, pay хуудас, Verify client + mock, callback, status, cron, `settleInvoice` | §7-ийн төлбөрийн тест бүгд ногоон |
| 6 | Admin (state machine, refund, CSV, alerts, eBarimt) | Буруу шилжилт татгалзагдана; refund үлдэгдлээс хэтрэхгүй |
| 7 | Review, account (устгах) | Зөвхөн delivered захиалгын бараанд review бичнэ |
| 8 | Stylist (model const-ийг docs-оос шалгана), mock AI, "жишээ контент" тэмдэглэгээ + `SHOW_SAMPLE_CONTENT` | Зэрэгцээ 10 хүсэлт явуулахад квот хэтрэхгүй |
| 9 | Имэйлүүд (монгол), legal ноорог [хаалттай], loading/empty/error, mobile | Утас + desktop дээр гараар шалгана |
| 10 | GitHub Actions CI (tsc, lint, vitest), production checklist | Доорх бүгд |

Үе бүрийн дараа: юу ажилласан, юу шалгагдсан, тестийн гаралт.

---

## 7. Тестүүд

- **Unit (Vitest):**
  - Гарын үсэг: зөв, буруу, хуучирсан `t`, previous secret, percent-encoded query.
  - Хүргэлт болон НӨАТ-ын тооцоо, `cartHash`.
  - Алдааны кодын ангилал, state machine.
- **Integration (Vitest + Neon тест branch, Verify mock):**
  1. Сүүлийн 1 ширхэгийг зэрэг 2 checkout авахад яг нэг нь амжилттай.
  2. Ижил callback 2 удаа + polling зэрэг ирэхэд event 1, имэйл 1.
  3. Буруу эсвэл хуучирсан гарын үсэг → 401.
  4. Дүн зөрвөл `amount_mismatch`, захиалга paid болохгүй.
  5. Callback ирэхгүй үед cron/poll захиалгыг paid болгоно.
  6. Үүсгэх үед timeout → ижил key-гээр дахин оролдоно, mock дээр нэг л нэхэмжлэх үүснэ.
  7. Hold дуусах / хэрэглэгч цуцлах → нөөц сэргэнэ; хожуу төлбөр (нөөцтэй → paid, нөөцгүй → `paid_needs_refund`).
  8. Verify 503/402 үед захиалга `pending`-д гацахгүй, ойлгомжтой алдаа гарна, alert бичигдэнэ.
  9. Refund үлдэгдлээс хэтрэхгүй, давхардсан bankReference татгалзагдана.
  10. eBarimt RESULT_UNKNOWN → ижил key-гээр давтана.
  11. Ижил cartHash-тай давхар submit → нэг захиалга.
- **E2E (Playwright, mock):** зочин → сагс → бүртгүүлэх → checkout → pay хуудас → mock-оор төлөх → success → admin shipped → timeline.
- **Хэрэгцээтэй зүйл:** Neon-ий тест branch-ийн `DATABASE_URL`-ийг та `.env.test`-д өөрөө хийнэ. Neon MCP энэ сессэд холбогдоогүй байна.

---

## 8. Seed-ийн үнэ (батлуулах)

| Slug | Монгол нэр (санал) | Репо ($) | Санал (₮) |
|---|---|---|---|
| cove-boucle-lounge-chair | Ков букле сандал | 1,290 | 3,490,000 |
| arc-walnut-side-table | Арк хушган ширээ | 340 | 890,000 |
| travertine-dome-lamp | Травертин дэнлүү | 289 | 790,000 |
| everyday-leather-tote | Өдөр тутмын арьсан цүнх | 245 | 649,000 |
| cable-knit-cardigan | Сүлжмэл кардиган | 168 | 459,000 |
| pleated-linen-table-lamp | Хуниастай маалинган дэнлүү | 149 | 389,000 |
| terra-vase-trio | Терра ваар (3-ын багц) | 124 | 329,000 |
| merino-crew-sweater | Мерино свитер | 98 | 289,000 |
| waffle-wool-throw | Вафли ноосон хөнжил | 96 | 259,000 |
| dune-stoneware-vase | Дюн шавар ваар | 68 | 139,000 |
| cashmere-rib-beanie | Ноолууран малгай | 58 | 89,000 |
| speckled-mug-set | Цэгтэй аяга (2-ын багц) | 42 | 59,000 |

- "Gifts under 150,000₮" хэсэгт малгай, аяга, ваар орно.
- Үнэгүй хүргэлтийн 200,000₮-ийн босгыг давуулахын тулд нэгээс олон бараа эсвэл үнэтэй бараа авах шаардлагатай.

---

## 9. Production checklist (launch-ийн өмнө)

1. ХХК-ийн бүртгэл, данс.
2. **Verify.MN:**
   - Төсөл үүсгэх, брэнд баталгаажуулах, QPay асаах (2%), данс холбох.
   - API key + callback secret.
   - IP allowlist **асаахгүй**.
3. Бодит 100₮-ийн гүйлгээ (preview deploy-ийн https URL дээр).
4. **eBarimt:** борлуулагчаар бүртгүүлж (e-invoice.ebarimt.mn) → `EBARIMT_ENABLED=true` → бодит нэг баримт олгоод буцаах туршилт хийнэ.
5. **Бусад тохиргоо:**
   - Domain + Resend DNS
   - Google OAuth
   - Neon Auth trusted domain
   - OpenAI-ийн төсвийн дээд хязгаар
   - Fingerprint Bot Detection
   - Vercel Pro cron
   - `VERIFY_MN_MODE=live`
6. **Контент ба хууль:**
   - Медиаг бодит зураг, видеогоор солих
   - Жишээ контентыг нуух
   - Legal хуудсыг хуульч, НӨАТ-ын асуудлыг нягтлан бодогчоор хянуулах
