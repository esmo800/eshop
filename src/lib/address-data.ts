// Static address lists for checkout and seed. Client-safe; no imports (plain Node loads this via the seed script).

export const UB = "Улаанбаатар";

/** Ulaanbaatar's 9 districts. Delivery inside these uses the UB rates. */
export const UB_DISTRICTS = [
  "Баянгол",
  "Баянзүрх",
  "Сонгинохайрхан",
  "Сүхбаатар",
  "Хан-Уул",
  "Чингэлтэй",
  "Налайх",
  "Багануур",
  "Багахангай",
] as const;

/** The 21 aimags (rural delivery rate). */
export const AIMAGS = [
  "Архангай",
  "Баян-Өлгий",
  "Баянхонгор",
  "Булган",
  "Говь-Алтай",
  "Говьсүмбэр",
  "Дархан-Уул",
  "Дорноговь",
  "Дорнод",
  "Дундговь",
  "Завхан",
  "Орхон",
  "Өвөрхангай",
  "Өмнөговь",
  "Сүхбаатар",
  "Сэлэнгэ",
  "Төв",
  "Увс",
  "Ховд",
  "Хөвсгөл",
  "Хэнтий",
] as const;

/** Region options for the address form: Ulaanbaatar first, then the aimags. */
export const REGIONS = [UB, ...AIMAGS] as const;
export const isUB = (region: string) => region === UB;
