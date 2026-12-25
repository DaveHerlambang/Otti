/** "24 Des 2026", in Jakarta time so server and browser always agree. */
export function formatCheckedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "tanggal gak diketahui";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

/** Keeps a "2026-09" month from the AI, unless it is malformed or in the future. */
export function cleanPriceDate(raw: unknown, now = new Date()): string | undefined {
  if (typeof raw !== "string") return undefined;
  const month = raw.trim().match(/^(20\d{2}-(?:0[1-9]|1[0-2]))(?:-\d{2})?$/)?.[1];
  return month && month <= now.toISOString().slice(0, 7) ? month : undefined;
}

const STALE_AFTER_MONTHS = 2;

/** "Sep 2026" when the price was already old on the day it was checked, else null. */
export function describeStalePrice(priceDate?: string, checkedAt?: string): string | null {
  if (!priceDate || !checkedAt) return null;
  const toMonths = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7));
  if (toMonths(checkedAt) - toMonths(priceDate) < STALE_AFTER_MONTHS) return null;
  return new Intl.DateTimeFormat("id-ID", { month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${priceDate}-01T00:00:00Z`)
  );
}
