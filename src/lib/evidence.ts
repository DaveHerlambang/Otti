import type { GroundingSource, ItemEvidence, ProductItem } from "./schema";
import { readShopPrice } from "./cost.ts";
import { extractRupiahAmounts } from "./rupiah.ts";
import { sentenceMentionsProduct } from "./source-match.ts";

/** A sentence from the answer that Google linked to one or more web pages. */
export interface RawGroundingSupport {
  text: string;
  chunkIndices: number[];
}

/** Lets "Rp 5,9 jutaan" support Rp 5.999.000, but not a different variant's price. */
const PRICE_TOLERANCE = 0.02;
const MAX_EVIDENCE = 4;

const MARKETPLACE_RE =
  /tokopedia|shopee|lazada|blibli|bukalapak|tiktok|zalora|sociolla|eraspace|erafone|ibox|digimap|datascrip|enterkomputer|bhinneka|electronic-?city|hartono/i;

/** Shops and the brand itself may back a price or spec, but not praise for the product. */
export function isSellerSource(source: GroundingSource, productName: string): boolean {
  // Vertex hides the real address behind a redirect, so the title often holds the domain
  const site = `${source.domain} ${source.title.includes(" ") ? "" : source.title}`;
  if (MARKETPLACE_RE.test(site)) return true;
  const brand = productName.trim().toLowerCase().split(/\s+/)[0]?.replace(/[^a-z0-9]/g, "");
  return Boolean(brand) && brand.length >= 2
    ? new RegExp(`(?:^|[\\s./-])${brand}(?:\\.|-?(?:id|indonesia|store|official))`, "i").test(site)
    : false;
}

function isClose(a: number, b: number): boolean {
  return Math.abs(a - b) <= b * PRICE_TOLERANCE;
}

/** Whether the sentence states the price that the card shows for this product. */
export function sentenceStatesPrice(
  item: Pick<ProductItem, "tagPrice" | "costData">,
  sentence: string
): boolean {
  const price = readShopPrice(item);
  if (price === undefined) return false;
  const shown = extractRupiahAmounts(item.tagPrice);
  if (shown.length > 0 && !shown.some((amount) => isClose(amount, price))) return false;
  return extractRupiahAmounts(sentence).some((amount) => isClose(amount, price));
}

/**
 * Links each product to the web pages that mention it and to the ones that back its
 * price. Google does not return page contents, so this proves that a linked sentence
 * states the price, not that the page itself was read.
 */
export function attachEvidence(params: {
  items: ProductItem[];
  sources: GroundingSource[];
  supports: RawGroundingSupport[];
  rawChunkIndexToSourceIndex: Map<number, number>;
  checkedAt: string;
  /** Products that are compared but were not researched in this call. */
  otherNames?: string[];
}): ProductItem[] {
  const { items, sources, supports, rawChunkIndexToSourceIndex, checkedAt } = params;

  return items.map((item, itemIdx) => {
    const rivals = [
      ...items.filter((_, idx) => idx !== itemIdx).map((it) => it.name),
      ...(params.otherNames ?? []),
    ].filter((name) => name !== item.name);
    const mentioned = new Set<number>();
    const priced = new Set<number>();
    const evidence: ItemEvidence[] = [];
    // Pages linked to "this product was not found" are about something else
    const isNotFound = /gak ketemu/i.test(item.tagPrice);

    for (const support of isNotFound ? [] : supports) {
      if (!sentenceMentionsProduct(item.name, support.text)) continue;
      const indices = support.chunkIndices.flatMap((raw) => {
        const mapped = rawChunkIndexToSourceIndex.get(raw);
        return mapped !== undefined && mapped < sources.length ? [mapped] : [];
      });
      if (indices.length === 0) continue;
      indices.forEach((idx) => mentioned.add(idx));
      if (evidence.length < MAX_EVIDENCE) {
        evidence.push({
          text: support.text.slice(0, 400),
          sourceIndices: [...new Set(indices)].slice(0, 4),
        });
      }
      // With two products in one sentence there is no telling whose price it is
      const isAmbiguous = rivals.some((name) => sentenceMentionsProduct(name, support.text));
      if (!isAmbiguous && sentenceStatesPrice(item, support.text)) {
        indices.forEach((idx) => priced.add(idx));
      }
    }

    const sorted = (set: Set<number>) => [...set].sort((a, b) => a - b).slice(0, 3);
    return {
      ...item,
      citation: { sourceIndices: sorted(mentioned), verified: mentioned.size > 0 },
      priceSourceIndices: sorted(priced),
      checkedAt,
      evidence,
    };
  });
}

export const CLAIM_NOT_FOUND = "Klaim iklannya belum ketemu";

/**
 * With pasted text and no web pages, a quoted ad claim can only come from that text. The
 * AI tends to make one up, so a quote whose words are mostly missing from it is dropped.
 */
export function dropInventedClaims(items: ProductItem[], pastedText: string): ProductItem[] {
  const words = (text: string) => text.toLowerCase().match(/[\p{L}\d]{4,}/gu) ?? [];
  const known = new Set(words(pastedText));
  return items.map((item) => {
    const quote = item.claim.match(/["“](.+)["”]/)?.[1];
    if (!quote || item.citation?.verified) return item;
    const claimed = words(quote);
    const found = claimed.filter((word) => known.has(word)).length;
    return claimed.length > 0 && found >= claimed.length * 0.6
      ? item
      : { ...item, claim: CLAIM_NOT_FOUND };
  });
}

/** Keeps only sources that really back this product and are not trying to sell it. */
export function pickRealitySources(
  item: ProductItem,
  claimed: unknown,
  sources: GroundingSource[]
): number[] {
  if (!Array.isArray(claimed)) return [];
  const allowed = new Set((item.evidence ?? []).flatMap((entry) => entry.sourceIndices));
  return [
    ...new Set(
      claimed
        // The prompt numbers sources from 1, like the badges do
        .map((n) => (typeof n === "number" ? n - 1 : -1))
        .filter(
          (idx) =>
            allowed.has(idx) && sources[idx] && !isSellerSource(sources[idx], item.name)
        )
    ),
  ].slice(0, 3);
}
