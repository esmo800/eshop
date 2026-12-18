// Seed data for scripts/seed.ts. Plain data, no imports: plain Node runs this file.
// SAMPLE CONTENT: product copy, reviews, customers and orders are invented for development and demos.
// Prices are the approved premium ₮ list (docs/IMPLEMENTATION_PLAN.md §8), VAT included.

type Color = { name: string; hex: string; image?: string };
type SeedProduct = {
  slug: string;
  name: string;
  category: string;
  priceMnt: number;
  compareAtMnt?: number;
  image: string;
  gallery: string[];
  video?: string;
  colors?: Color[];
  sizes?: string[];
  soldOutSizes?: string[];
  stock: number;
  isNew?: boolean;
  description: string;
  highlights: string[];
  specs: [string, string][];
};
type Status = "pending" | "paid" | "processing" | "shipped" | "delivered" | "cancelled" | "refunded" | "partially_refunded";
type SeedAddress = { region: string; district: string; khoroo: string; line1: string };
type SeedOrder = {
  status: Status;
  items: { slug: string; options?: string; qty: number }[];
  shippingMethod?: "ub_standard" | "ub_express" | "rural";
  refundedMnt?: number;
  carrier?: string;
  trackingNumber?: string;
  events: { status: Status; at: string; note?: string }[];
};

// Product videos live in ImageKit. Without an endpoint configured the products simply have no video.
const IK = process.env.NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT;
const video = (slug: string) => (IK ? `${IK}/maison/products/${slug}.mp4` : undefined);

export const categories = [
  { slug: "living", name: "Тавилга", image: "/images/cat-living.jpg", blurb: "Амьдарч буй өрөөнд тань зориулсан зөөлөн хэлбэртэй, уран тавилга." },
  { slug: "lighting", name: "Гэрэлтүүлэг", image: "/images/cat-lighting.jpg", blurb: "Маалинга, чулуу, цаасан бүрхүүлтэй дулаан, намуухан гэрэл." },
  { slug: "ceramics", name: "Керамик", image: "/images/cat-ceramics.jpg", blurb: "Ширээ, тавиурт зориулсан гар аргаар эргүүлсэн шавар эдлэл." },
  { slug: "textiles", name: "Нэхмэл эдлэл", image: "/images/cat-textiles.jpg", blurb: "Өрөө бүрийг зөөлрүүлэх ноос, маалинга, хөвөн нэхмэл." },
  { slug: "knitwear", name: "Ноосон хувцас", image: "/images/cat-knitwear.jpg", blurb: "Олон жил өмсөхөөр сүлжсэн мерино, ноолуур, ноосон хувцас." },
  { slug: "accessories", name: "Аксессуар", image: "/images/cat-accessories.jpg", blurb: "Өдөр бүр хэрэглэх, чимээгүй сайхан хийцтэй эдлэл." },
];

const SHIPPING_SPEC: [string, string] = ["Хүргэлт", "Улаанбаатарт 200,000₮-өөс дээш үнэгүй · 1–3 хоногт"];

export const products: SeedProduct[] = [
  {
    slug: "arc-walnut-side-table",
    name: "Арк хушган ширээ",
    category: "living",
    priceMnt: 890_000,
    compareAtMnt: 1_090_000,
    image: "/images/p-arc-side-table.jpg",
    gallery: ["/images/p-arc-side-table.jpg", "/images/l-arc-walnut-side-table.jpg"],
    video: video("arc-walnut-side-table"),
    stock: 14,
    description:
      "Америк хушны нэг хэсэг модоор эргүүлж хийсэн Арк хажуугийн ширээ нь элсэн цаг шиг зөөлөн хөлтэй бөгөөд аль ч талаас харсан адилхан гоё. Буйдан эсвэл ном унших сандлын хажууд дэнлүү, ном, халуун ундаагаа тавихад яг тохирно.",
    highlights: ["Америк хушны цул модоор эргүүлсэн", "Гараар түрхсэн байгалийн тосон өнгөлгөө", "Бүрэн угсарсан ирнэ"],
    specs: [
      ["Материал", "Америк хушны цул мод, байгалийн тосон өнгөлгөө"],
      ["Хэмжээ", "Ø 45 × Ө 52 см"],
      ["Жин", "9.5 кг"],
      ["Арчилгаа", "Зөөлөн хуурай даавуугаар арчина. Жилд нэг тосолно."],
      ["Үйлдвэрлэсэн", "Португал"],
      SHIPPING_SPEC,
    ],
  },
  {
    slug: "pleated-linen-table-lamp",
    name: "Хуниастай маалинган дэнлүү",
    category: "lighting",
    priceMnt: 389_000,
    image: "/images/p-pleated-lamp.jpg",
    gallery: ["/images/p-pleated-lamp.jpg", "/images/l-pleated-linen-table-lamp.jpg"],
    video: video("pleated-linen-table-lamp"),
    stock: 4,
    description:
      "Гараар хуниасалсан зааны ясан өнгийн маалинган бүрхүүл, судалтай шавар суурьтай. Асаахад маалинга нь зөөлөн хув өнгөөр гэрэлтэж, оффис бус орой гэрт тань дулаан гэрэл цацна.",
    highlights: ["Гараар хуниасалсан Бельгийн маалинган бүрхүүл", "Гараар паалантай судалтай шавар суурь", "Гэрэл тохируулагчтай, 2700K дулаан чийдэнтэй"],
    specs: [
      ["Материал", "Шавар суурь, маалинган бүрхүүл"],
      ["Хэмжээ", "Ø 36 × Ө 54 см"],
      ["Чийдэн", "E27, 8W LED, 2700K (хамт ирнэ)"],
      ["Утас", "2 м даавуун утас, гэрэл тохируулагчтай"],
      ["Үйлдвэрлэсэн", "Португал"],
      SHIPPING_SPEC,
    ],
  },
  {
    slug: "dune-stoneware-vase",
    name: "Дюн шавар ваар",
    category: "ceramics",
    priceMnt: 139_000,
    image: "/images/p-dune-vase.jpg",
    gallery: ["/images/p-dune-vase.jpg", "/images/l-dune-stoneware-vase.jpg"],
    video: video("dune-stoneware-vase"),
    stock: 32,
    description: "Зөөлөн толботой, хуурай элсэн өнгийн паалантай өндөр нарийн ваар. Ганцаараа ч бүрэн, ганц хатаасан мөчиртэй бол бүр ч гоё.",
    highlights: ["Ваар бүр гараар эргүүлсэн тул бага зэрэг ялгаатай", "Толботой царцмал элсэн паалан", "Дотор тал нь паалантай, ус гоожихгүй"],
    specs: [
      ["Материал", "Шавар"],
      ["Хэмжээ", "Ø 9 × Ө 34 см"],
      ["Арчилгаа", "Зөвхөн гараар угаана"],
      ["Үйлдвэрлэсэн", "Португал"],
      SHIPPING_SPEC,
    ],
  },
  {
    slug: "merino-crew-sweater",
    name: "Мерино свитер",
    category: "knitwear",
    priceMnt: 289_000,
    compareAtMnt: 369_000,
    image: "/images/p-merino-crew.jpg",
    gallery: ["/images/p-merino-crew.jpg", "/images/l-merino-crew-sweater.jpg"],
    video: video("merino-crew-sweater"),
    colors: [
      { name: "Шаргал", hex: "#d8ccbb", image: "/images/p-merino-crew.jpg" },
      { name: "Нүүрсэн саарал", hex: "#4a4744", image: "/images/p-merino-crew-charcoal.jpg" },
    ],
    sizes: ["XS", "S", "M", "L", "XL"],
    soldOutSizes: ["XL"],
    stock: 41,
    description:
      "Нарийн мерино ноосоор сүлжсэн өдөр тутмын свитер: давхарлахад хөнгөн, ганцаараа өмсөхөд дулаан. Бие хэсэг нь сул, ханцуй, энгэр нь нямбай сүлжмэл хүрээтэй.",
    highlights: ["100% нарийн мерино ноос, 17.5 микрон", "Сул загвартай: нягт өмсөх бол нэг размер бага ав", "Ноосны горимоор машинд угаана"],
    specs: [
      ["Материал", "100% нарийн мерино ноос"],
      ["Загвар", "Сул. Загвар өмсөгч 178 см, S размер өмссөн."],
      ["Арчилгаа", "Хүйтэн усаар ноосны горимоор угааж, дэлгэж хатаана."],
      ["Үйлдвэрлэсэн", "Итали"],
      SHIPPING_SPEC,
    ],
  },
  {
    slug: "cove-boucle-lounge-chair",
    name: "Ков букле сандал",
    category: "living",
    priceMnt: 3_490_000,
    image: "/images/cat-living.jpg",
    gallery: ["/images/cat-living.jpg", "/images/l-cove-boucle-lounge-chair.jpg"],
    stock: 6,
    isNew: true,
    description:
      "Цөцгий өнгийн бүдгэр букле даавуугаар бүрсэн, царс модон хөлтэй гүн, тухтай сандал. Бөөрөнхий нуруу нь түшлэгтэй сандлын овор хэмжээгүйгээр таныг тэвэрч сууна.",
    highlights: ["Ноос холимог букле бүрээс", "Царс модон цул хөл", "Суудал нь хотойдоггүй өндөр уян хөөсөн"],
    specs: [
      ["Материал", "Ноос холимог букле, царс мод, HR хөөс"],
      ["Хэмжээ", "Өр 78 × Гү 80 × Ө 74 см · Суудлын өндөр 42 см"],
      ["Арчилгаа", "Зөөлөн тоос сорогчоор цэвэрлэж, толбыг зөөлөн савантай усаар арчина."],
      ["Үйлдвэрлэсэн", "Португал"],
      ["Хүргэлт", "Том оврын хүргэлт, 2–3 долоо хоногт"],
    ],
  },
  {
    slug: "travertine-dome-lamp",
    name: "Травертин дэнлүү",
    category: "lighting",
    priceMnt: 790_000,
    image: "/images/cat-lighting.jpg",
    gallery: ["/images/cat-lighting.jpg", "/images/l-travertine-dome-lamp.jpg"],
    stock: 9,
    isNew: true,
    description: "Өнгөлсөн травертин баганан дээр зөөлөн маалинган бөмбөгөр бүрхүүлтэй. Суурь бүрийг нэг чулуугаар хийдэг тул хээ нь зөвхөн танд л байна.",
    highlights: ["Италийн өнгөлсөн травертин суурь", "Маалинган бөмбөгөр бүрхүүл", "Гэрэл тохируулагчтай, 2700K дулаан чийдэнтэй"],
    specs: [
      ["Материал", "Травертин, маалинга, гуулин холбоос"],
      ["Хэмжээ", "Ø 38 × Ө 48 см"],
      ["Чийдэн", "E27, 8W LED, 2700K (хамт ирнэ)"],
      ["Үйлдвэрлэсэн", "Итали"],
      SHIPPING_SPEC,
    ],
  },
  {
    slug: "terra-vase-trio",
    name: "Терра ваар (3-ын багц)",
    category: "ceramics",
    priceMnt: 329_000,
    image: "/images/cat-ceramics.jpg",
    gallery: ["/images/cat-ceramics.jpg", "/images/l-terra-vase-trio.jpg"],
    stock: 18,
    description: "Цөцгий, толботой элсэн, терракота өнгөтэй, хамтдаа тавихаар паалантай гар аргаар эргүүлсэн гурван ваар. Нэг дор бөөгнөрүүлэх эсвэл тавиур дээр тараан байрлуулаарай.",
    highlights: ["Гурван өөр өндөртэй 3 ширхэгийн багц", "Царцмал ба гялгар паалан хольсон", "Дотор тал нь паалантай, ус гоожихгүй"],
    specs: [
      ["Материал", "Шавар"],
      ["Хэмжээ", "Ө 16, 24, 30 см"],
      ["Арчилгаа", "Зөвхөн гараар угаана"],
      ["Үйлдвэрлэсэн", "Португал"],
      SHIPPING_SPEC,
    ],
  },
  {
    slug: "waffle-wool-throw",
    name: "Вафли ноосон хөнжил",
    category: "textiles",
    priceMnt: 259_000,
    image: "/images/cat-textiles.jpg",
    gallery: ["/images/cat-textiles.jpg", "/images/l-waffle-wool-throw.jpg"],
    colors: [{ name: "Цөцгийлөг", hex: "#d9cdb9" }],
    stock: 27,
    description: "Зөөлөн хурганы ноосоор гүн вафли хээтэй нэхсэн, цэвэрхэн захтай нөмрөг. Буйдан дээр хоёр хүнд хүрэлцэхүйц том, орны хөлд тавихад хөнгөн.",
    highlights: ["100% хурганы ноос", "130 × 180 см, хоёр хүнд хүрэлцэнэ", "Португалын гэр бүлийн нэхмэлийн үйлдвэрт нэхсэн"],
    specs: [
      ["Материал", "100% хурганы ноос"],
      ["Хэмжээ", "130 × 180 см"],
      ["Арчилгаа", "Хими цэвэрлэгээ эсвэл хүйтэн усаар гараар угаана"],
      ["Үйлдвэрлэсэн", "Португал"],
      SHIPPING_SPEC,
    ],
  },
  {
    slug: "cable-knit-cardigan",
    name: "Сүлжмэл кардиган",
    category: "knitwear",
    priceMnt: 459_000,
    image: "/images/cat-knitwear.jpg",
    gallery: ["/images/cat-knitwear.jpg", "/images/l-cable-knit-cardigan.jpg"],
    colors: [{ name: "Тэмээн шар", hex: "#a8784b" }],
    sizes: ["XS", "S", "M", "L", "XL"],
    soldOutSizes: ["XS"],
    stock: 22,
    isNew: true,
    description: "Дулаан тэмээн шар ноосоор том гөрмөл хээтэй сүлжсэн, жинхэнэ эвэр товчтой кардиган. Бага зэрэг том оёдолтой тул бүх зүйл дээр давхарлана.",
    highlights: ["80% ноос, 20% альпака", "Жинхэнэ эвэр товч", "Том загвар: ердийн размераа ав"],
    specs: [
      ["Материал", "80% ноос, 20% альпака"],
      ["Загвар", "Том (oversized)"],
      ["Арчилгаа", "Хүйтэн усаар гараар угааж, дэлгэж хатаана."],
      ["Үйлдвэрлэсэн", "Португал"],
      SHIPPING_SPEC,
    ],
  },
  {
    slug: "everyday-leather-tote",
    name: "Өдөр тутмын арьсан цүнх",
    category: "accessories",
    priceMnt: 649_000,
    image: "/images/cat-accessories.jpg",
    gallery: ["/images/cat-accessories.jpg", "/images/l-everyday-leather-tote.jpg"],
    colors: [{ name: "Бор шаргал", hex: "#b07a4a" }],
    stock: 3,
    description: "Ургамлын аргаар идээлсэн арьсаар хийсэн, доторлогоогүй хэлбэр барьсан цүнх. Өдөр бүр үүрэх тусам өнгө нь гүнзгийрч, зөөлөрнө. 15 инчийн зөөврийн компьютер болон бусад бүх зүйл багтана.",
    highlights: ["Ургамлын аргаар идээлсэн бүтэн арьс", "15 инчийн зөөврийн компьютер багтана", "Дотор цахилгаан халаастай"],
    specs: [
      ["Материал", "Ургамлын аргаар идээлсэн бүтэн арьс"],
      ["Хэмжээ", "Өр 40 × Ө 34 × Гү 14 см · Бариулын өндөр 24 см"],
      ["Арчилгаа", "Хэдэн сар тутам арьсны тос түрхэнэ"],
      ["Үйлдвэрлэсэн", "Испани"],
      SHIPPING_SPEC,
    ],
  },
  {
    slug: "speckled-mug-set",
    name: "Цэгтэй аяга (2-ын багц)",
    category: "ceramics",
    priceMnt: 59_000,
    image: "/images/p-speckled-mug-set.jpg",
    gallery: ["/images/p-speckled-mug-set.jpg", "/images/l-speckled-mug-set.jpg"],
    video: video("speckled-mug-set"),
    stock: 60,
    isNew: true,
    description: "Толботой цөцгий өнгийн паалантай, ёроолд нь шавар нь ил үлдсэн хоёр том аяга. Сайн аяга ямар байх ёстой яг тэр шиг гарт жинтэй.",
    highlights: ["2 ширхэгийн багц, тус бүр 350 мл", "Аяга таваг угаагч, богино долгионы зууханд тэсвэртэй", "Ёроол нь ил шавар"],
    specs: [
      ["Материал", "Шавар"],
      ["Багтаамж", "Тус бүр 350 мл"],
      ["Арчилгаа", "Аяга таваг угаагч, богино долгионы зууханд хэрэглэж болно"],
      ["Үйлдвэрлэсэн", "Португал"],
      SHIPPING_SPEC,
    ],
  },
  {
    slug: "cashmere-rib-beanie",
    name: "Ноолууран малгай",
    category: "accessories",
    priceMnt: 89_000,
    image: "/images/p-cashmere-rib-beanie.jpg",
    gallery: ["/images/p-cashmere-rib-beanie.jpg", "/images/l-cashmere-rib-beanie.jpg"],
    colors: [{ name: "Цөцгийлөг", hex: "#d6c9b5" }],
    stock: 35,
    description: "Цэвэр ноолуураар судалтай сүлжсэн, гүн эргүүлгэтэй зөөлөн малгай. Өвөлжин гараа сунгах жижиг тансаглал.",
    highlights: ["100% А зэрэглэлийн ноолуур", "Гүн эргүүлгэтэй", "Нэг размер"],
    specs: [
      ["Материал", "100% ноолуур"],
      ["Хэмжээ", "Нэг размер"],
      ["Арчилгаа", "Хүйтэн усаар гараар угааж, дэлгэж хатаана."],
      ["Үйлдвэрлэсэн", "Шотланд"],
      SHIPPING_SPEC,
    ],
  },
];

export const reviewTemplates = [
  { title: "Зурган дээрхтэй яг адилхан", body: "Хайрцгаа задлангуут чанар нь шууд мэдэгдэнэ. Зочны өрөөнд маань зурган дээрхээс ч гоё харагдаж байна, сав баглаа боодол нь хуванцаргүй байсан." },
  { title: "Хүлээсний үнэ цэнэтэй", body: "Амласнаас хоёр хоногийн өмнө ирсэн. Бат бөх, маш сайхан өнгөлгөөтэй, угаасаа энд байсан юм шиг санагдаж байна." },
  { title: "Гоё, бодсоноос арай жижиг", body: "Үнэхээр гоё эдлэл. Хэмжээг нь сайн хараарай: миний бодсоноос жаахан жижиг ч өрөөндөө яг тохирсон." },
  { title: "Хоёр дахь удаагаа авлаа", body: "Өөрийнхөөрөө нэг сар хэрэглээд найздаа бас авч өглөө. Асуултад маань нэг цагийн дотор хариулсан." },
];

/** "Hannah W." style: given name + surname initial. */
export const reviewAuthors = ["Номин Б.", "Тэмүүлэн Д.", "Сарангэрэл О.", "Билгүүн Г.", "Анужин Т.", "Ганбат Э.", "Мөнхзул Ц.", "Хулан С.", "Тэнгис Н.", "Энхжин Ж."];

export const CARRIERS = ["Өөрийн жолооч", "Монгол Шуудан", "Хүргэлтийн компани"] as const;

/** The seeded admin's own orders (shown on their account). Dates are fixed ISO times in the recent past. */
export const myOrders: SeedOrder[] = [
  {
    status: "shipped",
    items: [
      { slug: "merino-crew-sweater", options: "Шаргал · M", qty: 1 },
      { slug: "dune-stoneware-vase", qty: 1 },
    ],
    carrier: "Өөрийн жолооч",
    trackingNumber: "99112233",
    events: [
      { status: "paid", at: "2026-12-14T02:14:00Z" },
      { status: "processing", at: "2026-12-14T07:30:00Z", note: "Агуулахад савлав" },
      { status: "shipped", at: "2026-12-15T01:02:00Z", note: "Жолооч маргааш 10–14 цагт хүргэнэ" },
    ],
  },
  {
    status: "delivered",
    items: [
      { slug: "pleated-linen-table-lamp", qty: 1 },
      { slug: "speckled-mug-set", qty: 1 },
    ],
    carrier: "Өөрийн жолооч",
    trackingNumber: "99445566",
    events: [
      { status: "paid", at: "2026-11-26T11:41:00Z" },
      { status: "processing", at: "2026-11-27T00:10:00Z" },
      { status: "shipped", at: "2026-11-27T08:45:00Z" },
      { status: "delivered", at: "2026-11-28T05:20:00Z" },
    ],
  },
  {
    status: "delivered",
    items: [{ slug: "waffle-wool-throw", options: "Цөцгийлөг", qty: 1 }],
    shippingMethod: "ub_express",
    carrier: "Хүргэлтийн компани",
    trackingNumber: "MS-20261105-0017",
    events: [
      { status: "paid", at: "2026-11-05T04:02:00Z" },
      { status: "processing", at: "2026-11-05T05:00:00Z" },
      { status: "shipped", at: "2026-11-05T06:30:00Z" },
      { status: "delivered", at: "2026-11-05T11:12:00Z" },
    ],
  },
  {
    status: "refunded",
    items: [{ slug: "everyday-leather-tote", options: "Бор шаргал", qty: 1 }],
    events: [
      { status: "paid", at: "2026-10-08T01:15:00Z" },
      { status: "processing", at: "2026-10-08T06:00:00Z" },
      { status: "refunded", at: "2026-10-09T03:30:00Z", note: "Хүргэхээс өмнө захиалагчийн хүсэлтээр цуцалж, банкаар буцаав" },
    ],
  },
];

/** The seeded admin's address (their orders ship here). */
export const ownerAddress: SeedAddress & { phone: string } = {
  phone: "99001122",
  region: "Улаанбаатар",
  district: "Сүхбаатар дүүрэг",
  khoroo: "1-р хороо",
  line1: "Энхтайваны өргөн чөлөө 12, 3-р байр, 45 тоот",
};

type LineSpec = [slug: string, qty: number, options?: string];
type OtherOrder = [
  at: string,
  status: Status,
  name: string,
  phone: string,
  address: SeedAddress,
  lines: LineSpec[],
  opts?: { refundedMnt?: number; carrier?: string; trackingNumber?: string; shippingMethod?: "ub_standard" | "ub_express" | "rural" },
];

const ub = (district: string, khoroo: string, line1: string): SeedAddress => ({ region: "Улаанбаатар", district: `${district} дүүрэг`, khoroo: `${khoroo}-р хороо`, line1 });
const aimag = (region: string, sum: string, bag: string, line1: string): SeedAddress => ({ region, district: `${sum} сум`, khoroo: `${bag}-р баг`, line1 });

/** Detailed recent orders from other customers (admin demo data). Emails are generated at @example.com. */
export const otherOrders: OtherOrder[] = [
  ["2026-12-17T00:12:00Z", "pending", "Мишээл Б.", "88112233", ub("Хан-Уул", "15", "Зайсан, 7-р байр, 12 тоот"), [["travertine-dome-lamp", 1]]],
  ["2026-12-16T13:40:00Z", "paid", "Тэмүүлэн Г.", "99223344", ub("Баянзүрх", "26", "13-р хороолол, 21-р байр, 8 тоот"), [["cable-knit-cardigan", 1, "Тэмээн шар · M"], ["cashmere-rib-beanie", 1, "Цөцгийлөг"]]],
  ["2026-12-16T06:05:00Z", "processing", "Пүрэвсүрэн Р.", "95334455", ub("Сүхбаатар", "8", "Их сургуулийн гудамж 3, 4 тоот"), [["cove-boucle-lounge-chair", 1]]],
  ["2026-12-15T11:22:00Z", "processing", "Тэлмэн Л.", "80445566", aimag("Дархан-Уул", "Дархан", "5", "14-р хороолол, 2-р байр, 31 тоот"), [["speckled-mug-set", 2], ["dune-stoneware-vase", 1]], { shippingMethod: "rural" }],
  ["2026-12-14T08:48:00Z", "shipped", "Хонгорзул О.", "99556677", ub("Чингэлтэй", "4", "Бага тойруу 22, 6 тоот"), [["waffle-wool-throw", 1, "Цөцгийлөг"], ["pleated-linen-table-lamp", 1]], { carrier: "Өөрийн жолооч", trackingNumber: "99887766" }],
  ["2026-12-12T03:30:00Z", "delivered", "Саран Р.", "88667788", ub("Баянгол", "3", "Энхтайваны өргөн чөлөө 45, 18 тоот"), [["arc-walnut-side-table", 1]], { carrier: "Хүргэлтийн компани", trackingNumber: "MS-20261212-0102" }],
  ["2026-12-08T02:02:00Z", "partially_refunded", "Элбэг П.", "99778899", ub("Сонгинохайрхан", "20", "Толгойт, 9-р байр, 52 тоот"), [["merino-crew-sweater", 2, "Нүүрсэн саарал · S"], ["cashmere-rib-beanie", 1, "Цөцгийлөг"]], { carrier: "Өөрийн жолооч", trackingNumber: "99001144", refundedMnt: 289_000 }],
  ["2026-12-05T23:55:00Z", "delivered", "Мөнх-Эрдэнэ Б.", "95889900", aimag("Орхон", "Баян-Өндөр", "11", "Наадамчдын гудамж 6"), [["everyday-leather-tote", 1, "Бор шаргал"], ["speckled-mug-set", 1]], { carrier: "Монгол Шуудан", trackingNumber: "RR123456785MN", shippingMethod: "rural" }],
  ["2026-12-02T05:15:00Z", "cancelled", "Ариунзаяа Л.", "88990011", ub("Хан-Уул", "11", "Яармаг, 32-р байр, 7 тоот"), [["terra-vase-trio", 1]]],
];

/** Names + addresses for the generated order history behind the dashboard charts. */
export const customers: [name: string, address: SeedAddress][] = [
  ["Ану Б.", ub("Сүхбаатар", "1", "Сөүлийн гудамж 15, 20 тоот")],
  ["Батбаяр Д.", ub("Баянзүрх", "4", "Нарны зам 8, 2-р байр, 11 тоот")],
  ["Гэрэл Э.", ub("Хан-Уул", "3", "Чингисийн өргөн чөлөө 21, 9 тоот")],
  ["Дөлгөөн С.", ub("Баянгол", "16", "3-р хороолол, 40-р байр, 14 тоот")],
  ["Есүй Т.", ub("Чингэлтэй", "1", "Жуулчны гудамж 5, 33 тоот")],
  ["Жавхлан Ц.", ub("Сонгинохайрхан", "32", "Баянхошуу, 3-р байр, 6 тоот")],
  ["Золжаргал Н.", ub("Баянзүрх", "26", "13-р хороолол, 5-р байр, 71 тоот")],
  ["Индра М.", ub("Хан-Уул", "15", "Зайсан хилл, 2-р блок, 1203 тоот")],
  ["Лхагва Ж.", aimag("Орхон", "Баян-Өндөр", "4", "Уурхайчин 3-р байр, 15 тоот")],
  ["Марал Г.", aimag("Дархан-Уул", "Дархан", "12", "15-р хороолол, 7-р байр, 22 тоот")],
  ["Нандин О.", ub("Сүхбаатар", "6", "Бага тойруу 35, 4 тоот")],
  ["Оюунчимэг Б.", aimag("Хөвсгөл", "Мөрөн", "8", "Төв талбайн 2-р байр, 10 тоот")],
  ["Пүрэв Х.", ub("Баянгол", "7", "Энхтайваны өргөн чөлөө 74, 3 тоот")],
  ["Сувд А.", ub("Хан-Уул", "11", "Яармаг, 20-р байр, 48 тоот")],
  ["Төгөлдөр Р.", ub("Чингэлтэй", "5", "Их тойруу 12, 9 тоот")],
  ["Уянга Л.", aimag("Сэлэнгэ", "Сүхбаатар", "3", "Ардын гудамж 11")],
  ["Хүслэн Д.", ub("Баянзүрх", "8", "Цайз, 17-р байр, 26 тоот")],
  ["Цэлмэг П.", ub("Сонгинохайрхан", "20", "Толгойт, 14-р байр, 30 тоот")],
];
