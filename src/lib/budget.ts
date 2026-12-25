import type {
  BudgetFit,
  CategoryKey,
  PersonalRecommendation,
  ProductItem,
} from "./schema";
import { checkBpomList } from "./bpom.ts";
import { readMonthlyRent, settleCostData } from "./cost.ts";
import { extractRupiahAmounts, formatIdr } from "./rupiah.ts";
import { BPOM_LISTED_MAX_SCORE, namesItem } from "./scoring.ts";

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

/** Puts the pick on top of the scores, and drops a headline that praises another product. */
function favourPick(
  rec: PersonalRecommendation,
  items: ProductItem[],
  pick: ProductItem
): PersonalRecommendation {
  const itemScores = { ...rec.itemScores };
  const rivals = items.filter((it) => it.id !== pick.id);
  const best = Math.max(...rivals.map((it) => itemScores[it.id]));
  if (best >= itemScores[pick.id]) {
    itemScores[pick.id] = Math.min(100, best + 1);
    for (const rival of rivals) {
      itemScores[rival.id] = Math.min(itemScores[rival.id], itemScores[pick.id] - 1);
    }
  }
  const praisesRival =
    !namesItem(rec.headline, pick, items) &&
    rivals.some((it) => namesItem(rec.headline, it, items));
  return {
    ...rec,
    itemScores,
    headline: praisesRival ? `${pick.name} paling pas buat kebutuhan kamu` : rec.headline,
  };
}

/**
 * Combines the AI's recommendation with the computed budget status. A pick that turns
 * out to be over budget, or on BPOM's list, is replaced together with its text.
 */
export function finalizeRecommendation(
  rec: PersonalRecommendation,
  items: ProductItem[],
  maxBudget?: string,
  category?: CategoryKey
): PersonalRecommendation {
  const listedIds = new Set(
    items
      .filter((it) => checkBpomList(it.name, category).result === "listed")
      .map((it) => it.id)
  );
  const itemScores: Record<string, number> = {};
  for (const item of items) {
    const raw = rec.itemScores?.[item.id];
    const score =
      typeof raw === "number" && Number.isFinite(raw)
        ? Math.max(0, Math.min(100, Math.round(raw)))
        : item.scores.balanced;
    itemScores[item.id] = listedIds.has(item.id)
      ? Math.min(score, BPOM_LISTED_MAX_SCORE)
      : score;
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
  const check = budgetText ? checkBudget(items, budgetText, category) : null;
  const withBudget: PersonalRecommendation = check
    ? {
        ...base,
        budgetVerdict: check.verdict,
        itemBudgetFit: check.fit,
        itemOverBudgetIdr: check.overIdr,
      }
    : base;
  const original = items.find((it) => it.id === pickId);
  if (!original) return withBudget;
  const isListed = listedIds.has(original.id);
  if (!isListed && check?.fit[original.id] !== "over") {
    return favourPick(withBudget, items, original);
  }

  const replacement = byScore.find(
    (it) =>
      !listedIds.has(it.id) &&
      (!check || ["within", "tight"].includes(check.fit[it.id]))
  );
  const problem = isListed
    ? "namanya sama dengan produk di daftar bermasalah BPOM"
    : `lebih ${formatIdr(check!.overIdr[original.id])}`;
  if (!replacement) {
    const allOver = items.every((it) => check?.fit[it.id] === "over");
    return {
      ...withBudget,
      recommendedItemId: null,
      headline: isListed
        ? "Skip dulu, belum ada yang bisa Otti rekomendasiin"
        : allOver
          ? "Skip dulu, semuanya di atas budget kamu"
          : "Belum ada yang pasti masuk budget kamu",
      reasoning: [
        isListed
          ? `${original.name} ${problem}.`
          : `${original.name} paling cocok, tapi ${problem} dari budget kamu.`,
      ],
      tradeoffNote: isListed
        ? "Cari opsi lain yang nomor izin edarnya bisa kamu cek sendiri ya."
        : "Naikin budgetnya, tunggu promo, atau cari opsi lain dulu ya.",
    };
  }
  return {
    ...withBudget,
    recommendedItemId: replacement.id,
    headline: check
      ? `${replacement.name} paling pas yang masih masuk budget kamu`
      : `${replacement.name} paling pas buat kebutuhan kamu`,
    reasoning: [
      `Skornya paling tinggi di antara yang ${check ? "masuk budget" : "tersisa"} (${itemScores[replacement.id]}).`,
      isListed
        ? `${original.name} ${problem}.`
        : `${original.name} skornya ${itemScores[original.id]}, tapi ${problem}.`,
    ],
    tradeoffNote: replacement.minus,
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
