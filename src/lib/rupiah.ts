export function formatIdr(amount: number): string {
  if (!Number.isFinite(amount) || amount < 0) return "Rp 0";
  const formatted = Math.round(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `Rp ${formatted}`;
}

const MULTIPLIERS: Record<string, number> = {
  k: 1_000,
  rb: 1_000,
  ribu: 1_000,
  jt: 1_000_000,
  juta: 1_000_000,
  miliar: 1_000_000_000,
  milyar: 1_000_000_000,
};

const AMOUNT_RE =
  /(\$|€|£|\b(?:us|usd|sgd|myr|rm|eur)\s*\$?\s*)?(\brp\.?\s*|\bidr\s*)?(\d+(?:[.,]\d+)*)(?:\s*(miliar|milyar|juta|jt|ribu|rb|k)(?:an)?(?![a-z]))?/gi;

/** "5000 mAh", "12.000 ulasan" and "10rb terjual" are numbers, not prices. */
const NOT_MONEY_RE =
  /^\s*(?:mah|[kmgt]b|gr?|gram|kg|ml|l|liter|w|watt|k?hz|rpm|dpi|nits?|mm|cm|km|m2|jam|x|pcs|unit|ulasan|review|rating|terjual|pembeli|pengguna|orang|followers?)\b/i;

function parseDigits(digits: string, multiplier: number): number | null {
  // "1.250 jt" is a price of 1.25 million, while "1.500 rb" means 1500 thousand
  const dotsGroupThousands = multiplier < 1_000_000;
  if (dotsGroupThousands && /^\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?$/.test(digits)) {
    return Number(digits.replace(/[.,]\d{1,2}$/, "").replace(/[.,]/g, ""));
  }
  if (/^\d+(?:[.,]\d{1,3})?$/.test(digits)) return Number(digits.replace(",", "."));
  return null;
}

/** Every Rupiah amount written in the text, in order. Bare small numbers are skipped. */
export function extractRupiahAmounts(text: string): number[] {
  const amounts: number[] = [];
  for (const match of text.matchAll(AMOUNT_RE)) {
    const [whole, foreign, rupiah, digits, suffix] = match;
    if (foreign && !rupiah) continue;
    if (NOT_MONEY_RE.test(text.slice(match.index + whole.length))) continue;

    const multiplier = suffix ? MULTIPLIERS[suffix.toLowerCase()] : 1;
    const value = parseDigits(digits, multiplier);
    if (value === null) continue;
    // "4K" is a screen and "12900K" a processor, "200k" is a price
    if (suffix?.toLowerCase() === "k" && (value < 10 || value >= 1000)) continue;

    const amount = Math.round(value * multiplier);
    const looksLikeMoney = Boolean(rupiah || suffix) || /[.,]\d{3}/.test(digits);
    if (amount >= (looksLikeMoney ? 1_000 : 10_000)) amounts.push(amount);
  }
  return amounts;
}
