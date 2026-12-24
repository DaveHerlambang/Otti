import type {
  BudgetFit,
  CategoryKey,
  PersonalRecommendation,
  ProductItem,
} from "./schema";
import { readMonthlyRent, settleCostData } from "./cost.ts";
import { extractRupiahAmounts, formatIdr } from "./rupiah.ts";

/** Within budget, but with less than this share left over, counts as "tight". */
const TIGHT_SHARE = 0.9;

export interface BudgetCheck {
  budgetIdr: number | null;
  fit: Record<string, BudgetFit>;
  /** How far above the budget, only for products that are over it. */
  overIdr: Record<string, number>;
  verdict: string;
}

/** The highest amount wins, so "1-2 jt" means at most 2 million. */
export function parseBudget(text?: string): number | null {
  const amounts = extractRupiahAmounts(text ?? "");
  return amounts.length > 0 ? Math.max(...amounts) : null;
}

/**
 * Decides budget status from the first purchase, or from the monthly total for rent.
 * The AI only gets to explain the outcome.
 */
export function checkBudget(
  items: ProductItem[],
  maxBudget: string,
  category?: CategoryKey
): BudgetCheck {
  const parsed = parseBudget(maxBudget);
  const isYearly = /\b(?:tahun|thn|th)\b/i.test(maxBudget);
  const fit: Record<string, BudgetFit> = {};
  const overIdr: Record<string, number> = {};

  for (const item of items) {
    const costData = settleCostData(item, category);
    const rent = readMonthlyRent(costData, category);
    const price = rent ?? costData?.tagPriceIdr;
    if (parsed === null || !price) {
      fit[item.id] = "unknown";
      continue;
    }
    const budget = rent !== undefined && isYearly ? parsed / 12 : parsed;
    if (price > budget) {
      fit[item.id] = "over";
      overIdr[item.id] = Math.round(price - budget);
    } else {
      fit[item.id] = price > budget * TIGHT_SHARE ? "tight" : "within";
    }
  }

  if (parsed === null) {
    return {
      budgetIdr: null,
      fit,
      overIdr,
      verdict:
        'Budgetnya belum kebaca sebagai angka, jadi belum pasti mana yang masuk. Coba tulis kayak "1,5 jt" ya.',
    };
  }

  const inside = items.filter((it) => ["within", "tight"].includes(fit[it.id]));
  const verdict = [
    `${inside.length} dari ${items.length} barang masuk budget ${formatIdr(parsed)}.`,
    ...items
      .filter((it) => fit[it.id] === "over")
      .map((it) => `${it.name} lebih ${formatIdr(overIdr[it.id])}.`),
    ...items
      .filter((it) => fit[it.id] === "unknown")
      .map((it) => `Harga ${it.name} belum pasti.`),
  ].join(" ");
  return { budgetIdr: parsed, fit, overIdr, verdict };
}

/**
 * Combines the AI's recommendation with the computed budget status. A pick that turns
 * out to be over budget is replaced, together with the text that was written for it.
 */
export function finalizeRecommendation(
  rec: PersonalRecommendation,
  items: ProductItem[],
  maxBudget?: string,
  category?: CategoryKey
): PersonalRecommendation {
  const itemScores: Record<string, number> = {};
  for (const item of items) {
    const raw = rec.itemScores?.[item.id];
    itemScores[item.id] =
      typeof raw === "number" && Number.isFinite(raw)
        ? Math.max(0, Math.min(100, Math.round(raw)))
        : item.scores.balanced;
  }
  const byScore = [...items].sort((a, b) => itemScores[b.id] - itemScores[a.id]);
  const known = items.some((it) => it.id === rec.recommendedItemId);
  const pickId =
    rec.recommendedItemId === null || known
      ? rec.recommendedItemId
      : (byScore[0]?.id ?? null);

  const budgetText = maxBudget?.trim();
  const base: PersonalRecommendation = {
    ...rec,
    recommendedItemId: pickId,
    itemScores,
    budgetLabel: budgetText || undefined,
    budgetVerdict: undefined,
    itemBudgetFit: undefined,
    itemOverBudgetIdr: undefined,
  };
  if (!budgetText) return base;

  const check = checkBudget(items, budgetText, category);
  const withBudget: PersonalRecommendation = {
    ...base,
    budgetVerdict: check.verdict,
    itemBudgetFit: check.fit,
    itemOverBudgetIdr: check.overIdr,
  };
  if (pickId === null || check.fit[pickId] !== "over") return withBudget;

  const affordable = byScore.find((it) =>
    ["within", "tight"].includes(check.fit[it.id])
  );
  const original = items.find((it) => it.id === pickId)!;
  const overBy = formatIdr(check.overIdr[pickId]);
  if (!affordable) {
    const allOver = items.every((it) => check.fit[it.id] === "over");
    return {
      ...withBudget,
      recommendedItemId: null,
      headline: allOver
        ? "Skip dulu, semuanya di atas budget kamu"
        : "Belum ada yang pasti masuk budget kamu",
      reasoning: [
        `${original.name} paling cocok, tapi lebih ${overBy} dari budget kamu.`,
      ],
      tradeoffNote: "Naikin budgetnya, tunggu promo, atau cari opsi lain dulu ya.",
    };
  }
  return {
    ...withBudget,
    recommendedItemId: affordable.id,
    headline: `${affordable.name} paling pas yang masih masuk budget kamu`,
    reasoning: [
      `Skornya paling tinggi di antara yang masuk budget (${itemScores[affordable.id]}).`,
      `${original.name} skornya ${itemScores[pickId]}, tapi lebih ${overBy}.`,
    ],
    tradeoffNote: affordable.minus,
  };
}

/** Used when the AI answered but left out (or broke) its recommendation. */
export function recommendFromScores(
  items: ProductItem[],
  priority?: string
): PersonalRecommendation {
  const top = [...items].sort((a, b) => b.scores.balanced - a.scores.balanced)[0];
  return {
    prioritySummary: priority?.trim().slice(0, 80) || "Sesuai kebutuhan kamu",
    recommendedItemId: top.id,
    headline: `${top.name} skornya paling tinggi`,
    reasoning: [
      `Skor keseluruhannya ${top.scores.balanced}, tertinggi dari ${items.length} barang.`,
      "Otti gak sempat nulis alasan khusus buat prioritasmu, jadi ini murni dari skor.",
    ],
    tradeoffNote: top.minus,
    itemScores: Object.fromEntries(items.map((it) => [it.id, it.scores.balanced])),
  };
}
