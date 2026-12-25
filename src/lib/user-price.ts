import type {
  CategoryKey,
  ComparisonDataset,
  PersonalRecommendation,
  ProductItem,
} from "./schema";
import { checkBudget, finalizeRecommendation } from "./budget.ts";
import { isRent } from "./cost.ts";
import { extractRupiahAmounts, formatIdr } from "./rupiah.ts";
import { applyMetrics, composeHeadline } from "./scoring.ts";

/** What the user would really pay, in Rupiah. Lives in the browser only. */
export interface PriceEdit {
  price: number;
  shipping: number;
  fee: number;
  voucher: number;
}
export type PriceEdits = Record<string, PriceEdit>;

/** Lowest total that is still a believable price. */
export const MIN_PRICE = 1_000;
const MAX_PRICE = 100_000_000_000;

/** Reads "150000", "150.000" and "150rb". Null when it is not one clear amount. */
export function parseAmount(text: string): number | null {
  const trimmed = text.trim();
  if (/^\d+$/.test(trimmed)) {
    const value = Number(trimmed);
    return value <= MAX_PRICE ? value : null;
  }
  const amounts = extractRupiahAmounts(trimmed);
  return amounts.length === 1 && amounts[0] <= MAX_PRICE ? amounts[0] : null;
}

export function totalPrice(edit: PriceEdit): number {
  return edit.price + edit.shipping + edit.fee - edit.voucher;
}

/** Rent and subscriptions are entered per month. */
export function isMonthlyPrice(item: ProductItem, category?: CategoryKey): boolean {
  return isRent(item.costData ?? {}, category);
}

function withUserPrice(
  item: ProductItem,
  edit: PriceEdit,
  category?: CategoryKey
): ProductItem {
  const total = totalPrice(edit);
  const isMonthly = isMonthlyPrice(item, category);
  return {
    ...item,
    tagPrice: isMonthly ? `${formatIdr(total)}/bulan` : formatIdr(total),
    costData: {
      ...item.costData,
      tagPriceIdr: total,
      ...(isMonthly ? { netQty: 1, unit: "bulan" } : {}),
    },
    priceFromUser: true,
    // Otti's proof and date belong to the price that was replaced
    priceSourceIndices: [],
    priceDate: undefined,
  };
}

/**
 * Returns the comparison with the user's own prices. `dataset` stays untouched, so the
 * original prices come back as soon as an edit is removed.
 */
export function applyUserPrices(
  dataset: ComparisonDataset,
  edits: PriceEdits
): ComparisonDataset {
  if (!dataset.items.some((item) => edits[item.id])) return dataset;
  const priced = applyMetrics({
    ...dataset,
    items: dataset.items.map((item) =>
      edits[item.id] ? withUserPrice(item, edits[item.id], dataset.category) : item
    ),
  });
  // The AI wrote its headline for the old prices
  return { ...priced, headline: composeHeadline(priced.items) };
}

/** Re-checks a recommendation against changed prices, without asking the AI again. */
export function repriceRecommendation(
  rec: PersonalRecommendation,
  before: ProductItem[],
  after: ProductItem[],
  category?: CategoryKey
): PersonalRecommendation {
  const budget = rec.budgetLabel;
  const scoreOf = (item: ProductItem) => rec.itemScores[item.id] ?? 0;
  // The pick can be a stand-in for a favourite that was over budget, so start from the scores
  const favourite = [...after].sort(
    (a, b) =>
      scoreOf(b) - scoreOf(a) ||
      Number(b.id === rec.recommendedItemId) - Number(a.id === rec.recommendedItemId)
  )[0];
  if (!budget || favourite.id === rec.recommendedItemId) {
    return finalizeRecommendation(rec, after, budget, category);
  }

  const isAffordable = (fit?: string) => fit === "within" || fit === "tight";
  // If something already fitted, the AI said no for another reason than the price
  if (
    rec.recommendedItemId === null &&
    Object.values(checkBudget(before, budget, category).fit).some(isAffordable)
  ) {
    return finalizeRecommendation(rec, after, budget, category);
  }

  const fits = isAffordable(checkBudget(after, budget, category).fit[favourite.id]);
  return finalizeRecommendation(
    {
      ...rec,
      recommendedItemId: favourite.id,
      ...(fits && {
        headline: `${favourite.name} sekarang masuk budget kamu`,
        reasoning: ["Dengan harga yang kamu isi, ini yang paling cocok dan masih masuk budget."],
        tradeoffNote: favourite.minus,
      }),
    },
    after,
    budget,
    category
  );
}
