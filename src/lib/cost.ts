import type {
  CategoryKey,
  ComparisonDataset,
  CostBreakdown,
  ProductItem,
} from "./schema";
import { extractRupiahAmounts, formatIdr } from "./rupiah.ts";

/**
 * "Biaya asli" has one meaning everywhere: everything a buyer spends in 12 months of
 * normal use. When that cannot be known, prices are compared per content (only if all
 * products use the same unit) or not at all.
 */

interface NormalizedUnit {
  canonicalUnit: string;
  family: "mass_vol" | "count" | "time" | "other";
  /** Canonical units, or months for the "time" family, in one written unit. */
  multiplier: number;
}

const UNITS: Array<[string[], NormalizedUnit]> = [
  [["g", "gr", "gram", "grams"], { canonicalUnit: "g", family: "mass_vol", multiplier: 1 }],
  [["kg", "kilogram", "kilo"], { canonicalUnit: "g", family: "mass_vol", multiplier: 1000 }],
  [["ml", "cc", "mililiter"], { canonicalUnit: "ml", family: "mass_vol", multiplier: 1 }],
  [["l", "liter", "litre"], { canonicalUnit: "ml", family: "mass_vol", multiplier: 1000 }],
  [["pcs", "pc", "biji", "buah"], { canonicalUnit: "pcs", family: "count", multiplier: 1 }],
  [["lembar", "sheet", "sheets"], { canonicalUnit: "lembar", family: "count", multiplier: 1 }],
  [["hari", "day"], { canonicalUnit: "bln", family: "time", multiplier: 12 / 365 }],
  [["minggu", "week"], { canonicalUnit: "bln", family: "time", multiplier: 12 / 52 }],
  [["bulan", "bln", "month", "mo"], { canonicalUnit: "bln", family: "time", multiplier: 1 }],
  [["semester"], { canonicalUnit: "bln", family: "time", multiplier: 6 }],
  [["tahun", "thn", "th", "year", "yr"], { canonicalUnit: "bln", family: "time", multiplier: 12 }],
];
const COUNT_UNITS = ["kapsul", "tablet", "sachet", "porsi", "butir", "pasang"];

function normalizeUnit(rawUnit?: string): NormalizedUnit | null {
  const unit = rawUnit?.trim().toLowerCase().replace(/^(?:\/|per\s+)/, "").trim();
  if (!unit) return null;
  if (COUNT_UNITS.includes(unit)) {
    return { canonicalUnit: unit, family: "count", multiplier: 1 };
  }
  const known = UNITS.find(([names]) => names.includes(unit));
  return known?.[1] ?? { canonicalUnit: unit, family: "other", multiplier: 1 };
}

function positive(value: number | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

export function isRent(costData: CostBreakdown, category?: CategoryKey): boolean {
  return category === "kos" || normalizeUnit(costData.unit)?.family === "time";
}

const PERIOD_RE =
  /(?:\/|\bper\b|\bse(?=bulan|tahun|minggu|hari))\s*(\d+)?\s*(hari|minggu|bulan|bln|semester|tahun|thn|th)\b/i;

function differsALot(a: number, b: number): boolean {
  return Math.max(a, b) / Math.min(a, b) > 1.5;
}

/**
 * The AI writes the price twice: as text for the card and as a number for the maths. It
 * sometimes adds a zero to the number, so the text people see wins when the two clash.
 * Rent that clashes without a written period gets no price: "Rp 1.800.000" may be a
 * month or a year.
 */
export function settleCostData(
  item: Pick<ProductItem, "tagPrice" | "costData">,
  category?: CategoryKey
): CostBreakdown | undefined {
  const raw = item.costData;
  const structured = positive(raw?.tagPriceIdr);
  const shown = [...new Set(extractRupiahAmounts(item.tagPrice))];
  const single = shown.length === 1 ? shown[0] : undefined;

  const isTimed =
    category === "kos" || !raw?.unit || normalizeUnit(raw.unit)?.family === "time";
  const period = isTimed ? item.tagPrice.match(PERIOD_RE) : null;
  if (single && period) {
    return {
      ...raw,
      tagPriceIdr: single,
      netQty: Number(period[1] ?? 1) || 1,
      unit: period[2].toLowerCase(),
    };
  }
  if (!structured) return single ? { ...raw, tagPriceIdr: single } : raw;
  if (!single || !differsALot(structured, single)) return raw;

  // "Rp 25.000/lembar" next to 250.000 for 10, or a month's rent next to a year's
  const unit = normalizeUnit(raw!.unit);
  const qty = positive(raw!.netQty) ?? 1;
  const amount = unit?.family === "time" ? qty * unit.multiplier : qty;
  if (Math.abs(single * amount - structured) <= structured * 0.02) return raw;

  return { ...raw, tagPriceIdr: isRent(raw!, category) ? undefined : single };
}

/** What the buyer pays at the shop, or undefined when no single price is readable. */
export function readShopPrice(
  item: Pick<ProductItem, "tagPrice" | "costData">,
  category?: CategoryKey
): number | undefined {
  return positive(settleCostData(item, category)?.tagPriceIdr);
}

/** Rent plus recurring extras per month, or undefined for things that are not rented. */
export function readMonthlyRent(
  costData: CostBreakdown | undefined,
  category?: CategoryKey
): number | undefined {
  const price = positive(costData?.tagPriceIdr);
  if (!costData || !price || !isRent(costData, category)) return undefined;
  const unit = normalizeUnit(costData.unit);
  // Any other unit on a "kos" (such as m2) describes the room, not the rent period
  const months =
    unit?.family === "time" ? (positive(costData.netQty) ?? 1) * unit.multiplier : 1;
  return price / months + (positive(costData.monthlyExtraIdr) ?? 0);
}

function readUnitPrice(
  costData: CostBreakdown,
  category?: CategoryKey
): { unit: string; price: number; qty: number } | undefined {
  const price = positive(costData.tagPriceIdr);
  const netQty = positive(costData.netQty);
  const unit = normalizeUnit(costData.unit);
  if (!price || !netQty || !unit) return undefined;
  if (unit.family !== "mass_vol" && unit.family !== "count") return undefined;
  // A laptop's "1.4 kg" or a shaver's "1 pcs" is not something you use up
  if (category === "gadget" || category === "kos") return undefined;
  const usedUp = category === "skincare" || category === "fnb";
  if (unit.family === "count" && netQty <= 1 && !usedUp) return undefined;
  const qty = netQty * unit.multiplier;
  return { unit: unit.canonicalUnit, price: price / qty, qty };
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(value);
}

/** "0,3 bln" reads badly for things that last days, like a sheet mask. */
function formatPeriod(months: number): string {
  return months < 1
    ? `${Math.max(1, Math.round(months * 30))} hari`
    : `${formatNumber(months)} bln`;
}

function formatUnitPrice(unit: string, price: number): string {
  if ((unit === "g" || unit === "ml") && price < 1000) {
    return price >= 10
      ? `${formatIdr(price * 100)}/100 ${unit}`
      : `${formatIdr(price * 1000)}/${unit === "g" ? "kg" : "liter"}`;
  }
  return `${formatIdr(price)}/${unit}`;
}

/** Rebuys needed after the first purchase runs out, to cover 12 months. */
export function countRefills(
  usageMonths: number,
  refillMonths: number = usageMonths
): number {
  // The epsilon keeps 12 / 0.1 style float noise from adding a purchase
  return Math.max(0, Math.ceil((12 - usageMonths) / refillMonths - 1e-9));
}

/**
 * Computes the 12-month total (or, failing that, the price per content) from raw
 * numeric fields, so arithmetic never relies on the AI. `costNote` spells out every
 * assumption for the UI.
 */
export function computeItemCostBreakdown(
  raw?: CostBreakdown,
  category?: CategoryKey
): CostBreakdown | undefined {
  if (!raw) return undefined;
  const costData: CostBreakdown = { ...raw };
  delete costData.computedUnitLabel;
  delete costData.costNote;
  delete costData.effectiveCostIdr;
  delete costData.costBasis;

  const price = positive(costData.tagPriceIdr);
  if (!price) return costData;

  const monthlyExtra = positive(costData.monthlyExtraIdr) ?? 0;
  const oneTimeFee = positive(costData.oneTimeFeeIdr) ?? 0;
  const refillPrice = positive(costData.refillPriceIdr);
  const usageMonths = positive(costData.usageMonths);
  const annual = (total: number, notes: string[]): CostBreakdown => ({
    ...costData,
    computedUnitLabel: `${formatIdr(total)} (12 bln)`,
    costNote: notes.join(" · "),
    effectiveCostIdr: total,
    costBasis: "annual",
  });
  const extraNotes = [
    ...(monthlyExtra ? [`biaya rutin ${formatIdr(monthlyExtra)}/bln`] : []),
    ...(oneTimeFee ? [`biaya awal ${formatIdr(oneTimeFee)}`] : []),
  ];

  const monthlyRent = readMonthlyRent(costData, category);
  if (monthlyRent !== undefined) {
    return annual(monthlyRent * 12 + oneTimeFee, [
      `Rata-rata ${formatIdr(monthlyRent)}/bln`,
      ...extraNotes.map((note) => `termasuk ${note}`),
    ]);
  }

  const unitPrice = readUnitPrice(costData, category);
  const isUsedUp =
    Boolean(unitPrice) || category === "skincare" || category === "fnb";

  if (isUsedUp && !usageMonths) {
    if (!unitPrice) return costData;
    const refillUnitPrice =
      refillPrice && refillPrice / (positive(costData.refillQty)
        ? unitPrice.qty * (costData.refillQty! / costData.netQty!)
        : unitPrice.qty);
    return {
      ...costData,
      computedUnitLabel: formatUnitPrice(unitPrice.unit, unitPrice.price),
      costNote: [
        `Isi ${formatNumber(costData.netQty!)} ${costData.unit}`,
        ...(refillUnitPrice
          ? [`refill ${formatUnitPrice(unitPrice.unit, refillUnitPrice)}`]
          : []),
        "lama habisnya belum diketahui",
        ...extraNotes.map((note) => `belum termasuk ${note}`),
      ].join(" · "),
      effectiveCostIdr: unitPrice.price,
      costBasis: "unit",
    };
  }

  // Durable goods are only bought again when a refill price says so
  const rebuyPrice = refillPrice ?? (isUsedUp ? price : undefined);
  let refills = 0;
  if (rebuyPrice && usageMonths) {
    const refillQty = refillPrice ? positive(costData.refillQty) : undefined;
    const netQty = positive(costData.netQty);
    const refillMonths =
      refillQty && netQty ? usageMonths * (refillQty / netQty) : usageMonths;
    refills = countRefills(usageMonths, refillMonths);
  }

  const total =
    price + refills * (rebuyPrice ?? 0) + monthlyExtra * 12 + oneTimeFee;
  const period = usageMonths ? formatPeriod(usageMonths) : "";
  const notes = isUsedUp
    ? [`Asumsi 1 kemasan habis ${period}`]
    : ["Beli sekali"];
  if (refills > 0) {
    notes.push(
      `${refills}× ${refillPrice ? "refill" : "beli lagi"} ${formatIdr(rebuyPrice!)}` +
        (isUsedUp ? "" : ` tiap ${period}`)
    );
  } else if (refillPrice && !usageMonths) {
    notes.push(`belum termasuk refill ${formatIdr(refillPrice)}`);
  }
  if (unitPrice) notes.push(formatUnitPrice(unitPrice.unit, unitPrice.price));
  return annual(total, [...notes, ...extraNotes]);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

/** Later lookups by id (audit, budget, scores) would otherwise mix up two variants. */
export function ensureUniqueIds(items: ProductItem[]): ProductItem[] {
  const used = new Set<string>();
  return items.map((item, idx) => {
    let id = item.id;
    for (let n = idx + 1; used.has(id); n++) id = `${item.id}-${n}`;
    used.add(id);
    return id === item.id ? item : { ...item, id };
  });
}

/** Positions costs between cheapest and priciest, so `hemat` and the map always agree. */
function scoreCosts(items: ProductItem[], costs: number[]): ProductItem[] {
  const min = Math.min(...costs);
  const max = Math.max(...costs);
  return items.map((item, idx) => {
    if (max === min) {
      return {
        ...item,
        scores: { ...item.scores, hemat: 80 },
        coords: { ...item.coords, x: 56 },
      };
    }
    // Log scale, so a 3x price gap does not squeeze the other products together
    const cheapness =
      (Math.log(max) - Math.log(costs[idx])) / (Math.log(max) - Math.log(min));
    // A 5% price difference should not look like 46 vs 94
    const spread = Math.min(1, Math.log(max / min) / Math.log(2.5));
    const lerp = (low: number, high: number) => low + cheapness * (high - low);
    return {
      ...item,
      scores: {
        ...item.scores,
        hemat: clamp(lerp(76 - 30 * spread, 82 + 12 * spread), 38, 96),
      },
      coords: {
        ...item.coords,
        x: clamp(lerp(48 - 22 * spread, 62 + 20 * spread), 22, 84),
      },
    };
  });
}

/**
 * Computes every product's cost and ranks them on one shared basis. Without a shared
 * basis `costComparison` is "none" and nobody gets a price advantage.
 */
export function applyCostMetrics(dataset: ComparisonDataset): ComparisonDataset {
  const { category } = dataset;
  const items = ensureUniqueIds(dataset.items).map((item) => {
    const settled = settleCostData(item, category);
    const costData = computeItemCostBreakdown(settled, category);
    return {
      ...item,
      // An unusable price is kept, so that running this again finds the same clash
      costData:
        costData && !settled?.tagPriceIdr && item.costData?.tagPriceIdr
          ? { ...costData, tagPriceIdr: item.costData.tagPriceIdr }
          : costData,
      realPrice: costData?.computedUnitLabel ?? "Belum bisa dihitung",
    };
  });

  const annualCosts = items.flatMap((it) =>
    it.costData?.costBasis === "annual" ? [it.costData.effectiveCostIdr!] : []
  );
  if (annualCosts.length === items.length) {
    return {
      ...dataset,
      items: scoreCosts(items, annualCosts),
      costComparison: "annual",
    };
  }

  const unitPrices = items.flatMap((it) => {
    const unitPrice = it.costData && readUnitPrice(it.costData, category);
    return unitPrice ? [unitPrice] : [];
  });
  const sharesUnit =
    unitPrices.length === items.length &&
    unitPrices.every((entry) => entry.unit === unitPrices[0].unit);
  if (sharesUnit) {
    return {
      ...dataset,
      items: scoreCosts(items, unitPrices.map((entry) => entry.price)),
      costComparison: "unit",
    };
  }

  return {
    ...dataset,
    items: items.map((item) => ({
      ...item,
      scores: { ...item.scores, hemat: 50 },
      coords: { ...item.coords, x: 50 },
    })),
    costComparison: "none",
  };
}
