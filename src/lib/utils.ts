export { cn } from "cn"

const mnt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 })

/** Whole tögrög: 12000 -> "12,000₮" */
export const formatPrice = (amountMnt: number) => `${mnt.format(amountMnt)}₮`

const dateFmt = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Ulaanbaatar" })

/** "2026-12-06" or an ISO timestamp -> "2026.12.06" (the Ulaanbaatar day) */
export const formatDate = (d: string | Date) => dateFmt.format(new Date(d)).replaceAll("-", ".")
