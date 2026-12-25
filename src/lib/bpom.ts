import type { CategoryKey } from "./schema";
import { BPOM_ENTRIES, type BpomEntry } from "./bpom-list.ts";

export interface BpomCheck {
  /** "listed" is the same product, "similar" only shares its brand or most of its name. */
  result: "listed" | "similar" | "none";
  entry?: BpomEntry;
}

/** Indonesian and English names of the same thing, so spelling does not hide a match. */
const SYNONYMS: Record<string, string> = {
  krim: "cream",
  malam: "night",
  siang: "day",
  sabun: "soap",
  pemutih: "whitening",
  vit: "vitamin",
  moisturiser: "moisturizing",
  moisturizer: "moisturizing",
  tretinon: "tretinoin",
  warna: "colour",
  color: "colour",
};

/** Words that never make a product a different one. */
const NEUTRAL_WORDS = new Set([
  "and", "dan", "with", "the", "original", "ori", "asli", "paket", "bpom", "skincare",
  "obat", "luar", "new", "isi", "ukuran", "kemasan", "pot", "jar", "tube",
]);

/**
 * Brand names made only of these words also start the name of many honest products, such
 * as "Rose All Day" or "Retinol Night Serum", so the brand alone says nothing.
 */
const EVERYDAY_WORDS = new Set([
  "acne", "white", "collagen", "plus", "cream", "kelupas", "whitening", "night", "flek",
  "glow", "paten", "daily", "super", "herbal", "lotion", "retinol", "rose", "salep",
  "pelicin", "sunscreen", "bb", "glowing", "double", "express", "plant", "bubble",
  "dyeing", "brilliant", "natural", "special",
]);

const SIZE_RE = /\b\d+(?:[.,]\d+)?\s*(?:g|gr|gram|kg|ml|l|liter|pcs|oz)\b/g;

function toWords(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(SIZE_RE, " ")
    .replace(/['’]/g, "")
    // "U.V" is "uv", but "MI.BEAUTYCARE" is two words
    .replace(/\b([a-z])\.([a-z])\b/g, "$1$2")
    .match(/[a-z0-9]+/g);
  return (words ?? []).map((word) => SYNONYMS[word] ?? word);
}

function isDistinctiveBrand(brand: string[]): boolean {
  return brand.join("").length > 2 && !brand.every((word) => EVERYDAY_WORDS.has(word));
}

/**
 * Compares a product name with BPOM's list. Only the same brand with the same full
 * product name counts as listed: wrongly accusing an honest product hurts its seller.
 */
export function checkBpomList(name: string, category?: CategoryKey): BpomCheck {
  if (category === "gadget" || category === "kos" || category === "fnb") {
    return { result: "none" };
  }
  const words = toWords(name);
  const has = new Set(words);
  let similar: BpomEntry | undefined;

  for (const entry of BPOM_ENTRIES) {
    const brand = toWords(entry.brand);
    const product = toWords(entry.product);
    const startsWithBrand = brand.every((word, idx) => words[idx] === word);
    const needed = product.filter((word) => !NEUTRAL_WORDS.has(word) || brand.includes(word));
    const hasFullName = needed.every((word) => has.has(word));
    const extra = words.filter((word) => !product.includes(word) && !NEUTRAL_WORDS.has(word));

    if (startsWithBrand && hasFullName && extra.length === 0) {
      return { result: "listed", entry };
    }
    if (
      (startsWithBrand && isDistinctiveBrand(brand)) ||
      (hasFullName && new Set(needed).size >= 3)
    ) {
      similar ??= entry;
    }
  }
  // Outside cosmetics a shared brand name is most likely a coincidence
  return similar && category === "skincare"
    ? { result: "similar", entry: similar }
    : { result: "none" };
}

export function describeBpomReason(entry: BpomEntry): string {
  const status = {
    unregistered: "tanpa izin edar",
    revoked: "nomor izin edarnya sudah dicabut",
    prescription: "skincare etiket biru yang dijual bebas, diduga mengandung obat",
  }[entry.status];
  return [
    ...(entry.substance ? [`mengandung bahan dilarang/berbahaya (${entry.substance})`] : []),
    ...(entry.note ? [entry.note] : []),
    status,
  ].join(", ");
}
