export { cn } from "cn"

const mnt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 })

/** Whole tögrög: 12000 -> "12,000₮" */
export const formatPrice = (amountMnt: number) => `${mnt.format(amountMnt)}₮`

const dateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })

/** "2026-12-06" or an ISO timestamp -> "Dec 6, 2026" */
export const formatDate = (d: string | Date) => dateFmt.format(new Date(d))
