import type {
  CategoryKey,
  ComparisonDataset,
  CostBreakdown,
  GroundingSource,
  ItemCitation,
  PersonalRecommendation,
  ProductItem,
  SleeperPick,
} from "./schema";
import { sentenceMentionsProduct } from "./source-match.ts";

export interface RawGroundingSupport {
  text: string;
  chunkIndices: number[];
}

interface NormalizedUnit {
  canonicalUnit: string;
  family: "mass_vol" | "count" | "monthly" | "other";
  multiplier: number;
}

export function formatIdr(amount: number): string {
  if (!Number.isFinite(amount) || amount < 0) return "Rp 0";
  const rounded = Math.round(amount);
  const formatted = rounded
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `Rp ${formatted}`;
}

function normalizeUnit(rawUnit?: string): NormalizedUnit | null {
  if (!rawUnit) return null;
  const u = rawUnit.trim().toLowerCase().replace(/^\//, "");
  if (!u) return null;

  if (["g", "gr", "gram", "grams"].includes(u)) {
    return { canonicalUnit: "g", family: "mass_vol", multiplier: 1 };
  }
  if (["kg", "kilogram"].includes(u)) {
    return { canonicalUnit: "g", family: "mass_vol", multiplier: 1000 };
  }
  if (["ml", "cc"].includes(u)) {
    return { canonicalUnit: "ml", family: "mass_vol", multiplier: 1 };
  }
  if (["l", "liter", "litre"].includes(u)) {
    return { canonicalUnit: "ml", family: "mass_vol", multiplier: 1000 };
  }
  if (["pcs", "pc", "lembar", "sheet", "kapsul", "tablet", "sachet", "porsi", "butir", "pasang"].includes(u)) {
    return { canonicalUnit: u === "pc" ? "pcs" : u, family: "count", multiplier: 1 };
  }
  if (["bulan", "bln", "month", "mo"].includes(u)) {
    return { canonicalUnit: "bln", family: "monthly", multiplier: 1 };
  }
  return { canonicalUnit: u, family: "other", multiplier: 1 };
}

/**
 * Computes deterministic Indonesian Rupiah unit-cost / monthly / 12-month TCO
 * from raw numeric `costData` fields so arithmetic never relies on LLM math.
 */
export function computeItemCostBreakdown(
  costData?: CostBreakdown,
  category?: CategoryKey
): CostBreakdown | undefined {
  if (!costData) return undefined;

  const tagPrice =
    typeof costData.tagPriceIdr === "number" &&
    Number.isFinite(costData.tagPriceIdr) &&
    costData.tagPriceIdr > 0
      ? costData.tagPriceIdr
      : undefined;

  if (tagPrice === undefined) return costData;

  const unitInfo = normalizeUnit(costData.unit);
  const netQty =
    typeof costData.netQty === "number" &&
    Number.isFinite(costData.netQty) &&
    costData.netQty > 0
      ? costData.netQty
      : undefined;
  const refillPrice =
    typeof costData.refillPriceIdr === "number" &&
    Number.isFinite(costData.refillPriceIdr) &&
    costData.refillPriceIdr > 0
      ? costData.refillPriceIdr
      : undefined;
  const monthlyExtra =
    typeof costData.monthlyExtraIdr === "number" &&
    Number.isFinite(costData.monthlyExtraIdr) &&
    costData.monthlyExtraIdr > 0
      ? costData.monthlyExtraIdr
      : 0;
  const usageMonths =
    typeof costData.usageMonths === "number" &&
    Number.isFinite(costData.usageMonths) &&
    costData.usageMonths > 0
      ? costData.usageMonths
      : undefined;

  // Case 1: Monthly recurring (kos, internet, subscription)
  if (category === "kos" || unitInfo?.family === "monthly") {
    const monthlyTotal = Math.round(tagPrice + monthlyExtra);
    const label =
      monthlyExtra > 0
        ? `${formatIdr(monthlyTotal)}/bln (+${formatIdr(monthlyExtra)} ekstra)`
        : `${formatIdr(monthlyTotal)}/bln`;
    return {
      ...costData,
      computedUnitLabel: label,
      effectiveCostIdr: monthlyTotal,
      costBasis: "monthly",
    };
  }

  // Case 2: Consumable unit-cost (skincare g/ml, F&B, sachets, sheets)
  if (
    netQty &&
    unitInfo &&
    (unitInfo.family === "mass_vol" || unitInfo.family === "count")
  ) {
    const normalizedQty = netQty * unitInfo.multiplier;
    const perUnit = tagPrice / normalizedQty;
    const refillPerUnit = refillPrice ? refillPrice / normalizedQty : undefined;

    const label = refillPerUnit
      ? `${formatIdr(perUnit)}/${unitInfo.canonicalUnit} (refill ${formatIdr(refillPerUnit)}/${unitInfo.canonicalUnit})`
      : `${formatIdr(perUnit)}/${unitInfo.canonicalUnit} (${Math.round(normalizedQty)}${unitInfo.canonicalUnit})`;

    return {
      ...costData,
      computedUnitLabel: label,
      effectiveCostIdr: Math.round(refillPerUnit ?? perUnit),
      costBasis: "unit",
    };
  }

  // Case 3: Hardware / durable goods with refill or 12-month operating extra
  if ((refillPrice && usageMonths) || monthlyExtra > 0) {
    const refillsPerYear =
      refillPrice && usageMonths
        ? Math.max(0, Math.floor(12 / usageMonths) - 1)
        : 0;
    const annualExtra = Math.round(
      refillsPerYear * (refillPrice ?? 0) + monthlyExtra * 12
    );
    const tco12m = Math.round(tagPrice + annualExtra);
    return {
      ...costData,
      computedUnitLabel:
        tco12m > tagPrice
          ? `${formatIdr(tco12m)} (estimasi 1 thn)`
          : formatIdr(tagPrice),
      effectiveCostIdr: tco12m,
      costBasis: "total",
    };
  }

  if (refillPrice) {
    const withFirstRefill = Math.round(tagPrice + refillPrice);
    return {
      ...costData,
      computedUnitLabel: `${formatIdr(withFirstRefill)} (termasuk +${formatIdr(refillPrice)} aksesori/refill)`,
      effectiveCostIdr: withFirstRefill,
      costBasis: "total",
    };
  }

  return {
    ...costData,
    computedUnitLabel: formatIdr(tagPrice),
    effectiveCostIdr: Math.round(tagPrice),
    costBasis: "total",
  };
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

/**
 * Applies deterministic TCO calculation to every item and calibrates `scores.hemat`
 * plus Sweet Spot 2D Map `coords.x` monotonically when all items share the same
 * comparable cost basis — preventing LLM contradictions between `hemat` and `x`.
 */
export function calibrateCostMetrics(
  items: ProductItem[],
  category?: CategoryKey
): ProductItem[] {
  const enriched = items.map((item) => {
    const computed = computeItemCostBreakdown(item.costData, category);
    if (!computed?.computedUnitLabel) return item;

    return {
      ...item,
      costData: computed,
      realPrice: computed.computedUnitLabel,
    };
  });

  const validCosts = enriched
    .map((it) => ({
      id: it.id,
      cost: it.costData?.effectiveCostIdr,
      basis: it.costData?.costBasis,
    }))
    .filter(
      (entry): entry is { id: string; cost: number; basis: "unit" | "monthly" | "total" } =>
        typeof entry.cost === "number" &&
        Number.isFinite(entry.cost) &&
        entry.cost > 0 &&
        Boolean(entry.basis)
    );

  // Only override scores.hemat and coords.x if ALL items have valid, same-basis costs
  if (validCosts.length !== enriched.length || validCosts.length < 2) {
    return enriched;
  }

  const firstBasis = validCosts[0].basis;
  const allSameBasis = validCosts.every((v) => v.basis === firstBasis);
  if (!allSameBasis) {
    return enriched;
  }

  const minCost = Math.min(...validCosts.map((v) => v.cost));
  const maxCost = Math.max(...validCosts.map((v) => v.cost));
  const costMap = new Map(validCosts.map((v) => [v.id, v.cost]));

  return enriched.map((item) => {
    const cost = costMap.get(item.id)!;
    if (maxCost === minCost) {
      return {
        ...item,
        scores: { ...item.scores, hemat: 80 },
        coords: { ...item.coords, x: 56 },
      };
    }

    // Use log-ratio normalization so a 3x price gap maps smoothly without cramping
    const logMin = Math.log(minCost);
    const logMax = Math.log(maxCost);
    const logCur = Math.log(cost);
    // cheapness: 1 = cheapest in set, 0 = most expensive in set
    const cheapness = (logMax - logCur) / (logMax - logMin);

    // Spread scales gently with actual price ratio (e.g. 5% diff shouldn't be 45 vs 94)
    const ratio = maxCost / minCost;
    const spreadFactor = Math.min(1, Math.log(ratio) / Math.log(2.5));
    const hematLow = Math.round(76 - 30 * spreadFactor); // 46..76
    const hematHigh = Math.round(82 + 12 * spreadFactor); // 82..94
    const xLow = Math.round(48 - 22 * spreadFactor); // 26..48
    const xHigh = Math.round(62 + 20 * spreadFactor); // 62..82

    const nextHemat = clamp(hematLow + cheapness * (hematHigh - hematLow), 38, 96);
    const nextX = clamp(xLow + cheapness * (xHigh - xLow), 22, 84);

    return {
      ...item,
      scores: {
        ...item.scores,
        hemat: nextHemat,
      },
      coords: {
        ...item.coords,
        x: nextX,
      },
    };
  });
}

/**
 * Maps Vertex AI `groundingMetadata.groundingSupports` segments onto individual
 * `ProductItem`s using deduplicated source indices (pointing into `sources[]`).
 * A match only means the source mentions that exact product, not that its price fits.
 */
export function mapGroundingSupportsToItems(
  items: ProductItem[],
  sources: GroundingSource[],
  supports: RawGroundingSupport[],
  rawChunkIndexToSourceIndex: Map<number, number>
): ProductItem[] {
  if (sources.length === 0 || supports.length === 0) {
    return items.map((it) => ({
      ...it,
      citation: { sourceIndices: [], verified: false },
    }));
  }

  return items.map((item) => {
    const matchedIndices = new Set<number>();

    for (const sup of supports) {
      if (sentenceMentionsProduct(item.name, sup.text)) {
        for (const rawIdx of sup.chunkIndices) {
          const mapped = rawChunkIndexToSourceIndex.get(rawIdx);
          if (mapped !== undefined && mapped < sources.length) {
            matchedIndices.add(mapped);
          }
        }
      }
    }

    const sourceIndices = Array.from(matchedIndices)
      .sort((a, b) => a - b)
      .slice(0, 3);

    const citation: ItemCitation = {
      sourceIndices,
      verified: sourceIndices.length > 0,
    };

    return {
      ...item,
      citation,
    };
  });
}

/**
 * Merges a newly researched contender into an existing comparison dataset:
 * - Deduplicates `id` and appends with a fresh swatch
 * - Merges new `sources` without shifting existing items' citation indices
 * - Re-calibrates deterministic TCO (`hemat` + `coords.x`) across all items
 */
export function mergeContenderIntoDataset(params: {
  dataset: ComparisonDataset;
  newItem: ProductItem;
  newSources: GroundingSource[];
  newSupports: RawGroundingSupport[];
  rawChunkIndexToNewSourceIndex: Map<number, number>;
  newSearchQueries?: string[];
  swatch: string;
}): { dataset: ComparisonDataset; addedItemId: string } {
  const {
    dataset,
    newItem,
    newSources,
    newSupports,
    rawChunkIndexToNewSourceIndex,
    newSearchQueries = [],
    swatch,
  } = params;

  const existingIds = new Set(dataset.items.map((it) => it.id));
  let safeId = newItem.id.trim() || `opsi-${dataset.items.length + 1}`;
  if (existingIds.has(safeId)) {
    safeId = `${safeId}-${dataset.items.length + 1}`;
  }

  // Merge sources while preserving existing indices 0..existingSources.length-1
  const mergedSources: GroundingSource[] = [...(dataset.sources ?? [])];
  const urlToMergedIndex = new Map<string, number>();
  mergedSources.forEach((s, idx) => urlToMergedIndex.set(s.url, idx));

  const newSourceIndexToMerged = new Map<number, number>();
  newSources.forEach((src, nIdx) => {
    const existingIdx = urlToMergedIndex.get(src.url);
    if (existingIdx !== undefined) {
      newSourceIndexToMerged.set(nIdx, existingIdx);
    } else if (mergedSources.length < 14) {
      const nextIdx = mergedSources.length;
      urlToMergedIndex.set(src.url, nextIdx);
      newSourceIndexToMerged.set(nIdx, nextIdx);
      mergedSources.push(src);
    }
  });

  const remappedRawChunks = new Map<number, number>();
  for (const [rawIdx, localIdx] of rawChunkIndexToNewSourceIndex.entries()) {
    const mergedIdx = newSourceIndexToMerged.get(localIdx);
    if (mergedIdx !== undefined) {
      remappedRawChunks.set(rawIdx, mergedIdx);
    }
  }

  const candidateItem: ProductItem = {
    ...newItem,
    id: safeId,
    swatch,
  };

  const [citedNewItem] = mapGroundingSupportsToItems(
    [candidateItem],
    mergedSources,
    newSupports,
    remappedRawChunks
  );

  const calibratedAll = calibrateCostMetrics(
    [...dataset.items, citedNewItem],
    dataset.category
  );

  const mergedQueries = Array.from(
    new Set([...(dataset.searchQueries ?? []), ...newSearchQueries])
  ).slice(0, 12);

  return {
    addedItemId: safeId,
    dataset: {
      ...dataset,
      items: calibratedAll,
      sources: mergedSources,
      searchQueries: mergedQueries,
      // Clear stale personal recommendation since contenders changed
      recommendation: undefined,
    },
  };
}

export interface AuditPassItemPatch {
  id: string;
  vibeLine?: string;
  claim?: string;
  reality?: string;
  minus?: string;
  longTermIssues?: string;
  scores?: {
    balanced?: number;
    nyaman?: number;
    awet?: number;
  };
  coordY?: number;
}

export interface AuditPassPayload {
  headline: string;
  clarifierQuestions?: string[];
  sleeperPick?: SleeperPick | null;
  itemAudits: AuditPassItemPatch[];
  recommendation?: PersonalRecommendation;
}

/** Shown only while Pass 2 is still running. */
export const PENDING_AUDIT_TEXT = {
  headline: "Otti lagi bedah klaim iklan & cari jebakannya...",
  vibeLine: "Fakta inti siap, Otti lagi audit klaimnya...",
  claim: 'Klaim: "Lagi dibedah Otti..."',
  reality:
    "Otti lagi nyocokin klaim marketing vs keluhan lapangan 3–6 bulan...",
} as const;

/** Replaces the pending text once it is clear the audit did not deliver. */
export const UNAUDITED_TEXT = {
  vibeLine:
    "Ringkasan Otti belum jadi. Cek harga, kelebihan & minusnya langsung di sini ya.",
  claim: "Klaim iklan barang ini belum sempat Otti bedah",
  reality:
    "Otti belum ngecek klaimnya, jadi jangan dianggap aman dulu ya.",
} as const;

const AUDITED_FIELDS = ["vibeLine", "claim", "reality"] as const;

export function isItemAudited(item: ProductItem): boolean {
  return AUDITED_FIELDS.every(
    (key) =>
      item[key] !== PENDING_AUDIT_TEXT[key] && item[key] !== UNAUDITED_TEXT[key]
  );
}

/**
 * Closes an audit, whether it worked or not: no "lagi dibedah" text survives, and
 * `auditStatus` says how much of the dataset was really audited.
 */
export function settleAudit(
  dataset: ComparisonDataset,
  hasVerdict: boolean
): ComparisonDataset {
  const auditedCount = dataset.items.filter(isItemAudited).length;
  const allAudited = auditedCount === dataset.items.length;

  return {
    ...dataset,
    headline:
      dataset.headline === PENDING_AUDIT_TEXT.headline
        ? `${dataset.items.length} barang siap diadu: cek hitungan harganya dulu ya`
        : dataset.headline,
    items: dataset.items.map((item) => {
      const next = { ...item };
      for (const key of AUDITED_FIELDS) {
        if (next[key] === PENDING_AUDIT_TEXT[key]) next[key] = UNAUDITED_TEXT[key];
      }
      return next;
    }),
    auditStatus:
      allAudited && hasVerdict
        ? "done"
        : auditedCount > 0
          ? "partial"
          : "failed",
  };
}

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function textOr(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

/**
 * Repairs one product written by the AI so a small slip, such as a map position
 * just outside its range, does not throw away the whole answer. `name` stays empty
 * when missing: callers decide whether a nameless product is acceptable.
 */
export function sanitizeProductItem(
  raw: unknown,
  index: number,
  swatch: string
): ProductItem {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;
  const rawScores = (obj.scores ?? {}) as Record<string, unknown>;
  const rawCoords = (obj.coords ?? {}) as Record<string, unknown>;
  const score = (key: string) => clampInt(finiteOr(rawScores[key], 78), 0, 100);
  const nyaman = score("nyaman");

  // On the map a small y means better quality. A y outside the range usually means
  // the AI read the axis backwards, so clamping would put the best product last.
  const rawY = finiteOr(rawCoords.y, 45);
  const y = rawY >= 14 && rawY <= 86 ? rawY : 100 - nyaman;

  const good = (Array.isArray(obj.good) ? obj.good : [])
    .map((point) => textOr(point, ""))
    .filter(Boolean)
    .slice(0, 4);

  const rows: Record<string, string> = {};
  if (obj.rows && typeof obj.rows === "object" && !Array.isArray(obj.rows)) {
    for (const [key, value] of Object.entries(obj.rows)) {
      if (typeof value === "string") rows[key] = value;
      else if (typeof value === "number") rows[key] = String(value);
    }
  }

  const tagPrice = textOr(obj.tagPrice, "Cek harga");
  return {
    id: textOr(obj.id, `opsi-${index + 1}`),
    name: textOr(obj.name, ""),
    variantAssumed: textOr(obj.variantAssumed, "") || undefined,
    swatch,
    tagPrice,
    realPrice: textOr(obj.realPrice, tagPrice),
    costData: sanitizeCostData(obj.costData),
    scores: {
      balanced: score("balanced"),
      hemat: score("hemat"),
      nyaman,
      awet: score("awet"),
    },
    coords: {
      x: clampInt(finiteOr(rawCoords.x, 50), 12, 90),
      y: clampInt(y, 14, 86),
    },
    vibeLine: textOr(obj.vibeLine, UNAUDITED_TEXT.vibeLine),
    good: good.length > 0 ? good : ["Data spek awal sudah dikumpulkan"],
    minus: textOr(obj.minus, "Cek detail kompromi di tabel."),
    longTermIssues: textOr(obj.longTermIssues, "") || undefined,
    claim: textOr(obj.claim, UNAUDITED_TEXT.claim),
    reality: textOr(obj.reality, UNAUDITED_TEXT.reality),
    rows,
  };
}

/**
 * Pure sanitizer for LLM-emitted `costData` before Zod validation:
 * strips `null`, non-finite numbers, negative amounts, and `<= 0` values on
 * strictly positive fields (`netQty`, `usageMonths`) while keeping valid fields intact.
 */
export function sanitizeCostData(raw: unknown): CostBreakdown | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const out: CostBreakdown = {};

  const assignNonNeg = (
    key: "tagPriceIdr" | "refillPriceIdr" | "monthlyExtraIdr" | "effectiveCostIdr"
  ) => {
    const val = obj[key];
    if (typeof val === "number" && Number.isFinite(val) && val >= 0) {
      out[key] = val;
    }
  };

  const assignPositive = (key: "netQty" | "usageMonths") => {
    const val = obj[key];
    if (typeof val === "number" && Number.isFinite(val) && val > 0) {
      out[key] = val;
    }
  };

  assignNonNeg("tagPriceIdr");
  assignPositive("netQty");
  assignNonNeg("refillPriceIdr");
  assignNonNeg("monthlyExtraIdr");
  assignPositive("usageMonths");
  assignNonNeg("effectiveCostIdr");

  if (typeof obj.unit === "string") {
    const trimmed = obj.unit.trim().slice(0, 24);
    if (trimmed.length > 0) out.unit = trimmed;
  }

  if (typeof obj.computedUnitLabel === "string") {
    const trimmed = obj.computedUnitLabel.trim();
    if (trimmed.length > 0) out.computedUnitLabel = trimmed;
  }

  if (
    obj.costBasis === "unit" ||
    obj.costBasis === "monthly" ||
    obj.costBasis === "total"
  ) {
    out.costBasis = obj.costBasis;
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Merges Pass 2 (Cynical Auditor) output onto a calibrated Pass 1 dataset while
 * keeping deterministic TCO math (`scores.hemat`, `coords.x`, `costData`),
 * `citation` badges, and `sources` strictly intact.
 */
export function mergeAuditIntoDataset(
  pass1Dataset: ComparisonDataset,
  audit: AuditPassPayload
): ComparisonDataset {
  const auditById = new Map<string, AuditPassItemPatch>();
  for (const patch of audit.itemAudits ?? []) {
    if (patch?.id) auditById.set(patch.id, patch);
  }

  const mergedItems: ProductItem[] = pass1Dataset.items.map((item) => {
    const patch = auditById.get(item.id);
    if (!patch) return item;

    return {
      ...item,
      vibeLine: patch.vibeLine?.trim() || item.vibeLine,
      claim: patch.claim?.trim() || item.claim,
      reality: patch.reality?.trim() || item.reality,
      minus: patch.minus?.trim() || item.minus,
      longTermIssues: patch.longTermIssues?.trim() || item.longTermIssues,
      scores: {
        balanced:
          typeof patch.scores?.balanced === "number" &&
          Number.isFinite(patch.scores.balanced)
            ? clampInt(patch.scores.balanced, 0, 100)
            : item.scores.balanced,
        // Locked to deterministic TCO calibration from Pass 1
        hemat: item.scores.hemat,
        nyaman:
          typeof patch.scores?.nyaman === "number" &&
          Number.isFinite(patch.scores.nyaman)
            ? clampInt(patch.scores.nyaman, 0, 100)
            : item.scores.nyaman,
        awet:
          typeof patch.scores?.awet === "number" &&
          Number.isFinite(patch.scores.awet)
            ? clampInt(patch.scores.awet, 0, 100)
            : item.scores.awet,
      },
      coords: {
        // Locked to deterministic TCO calibration from Pass 1
        x: item.coords.x,
        y:
          typeof patch.coordY === "number" && Number.isFinite(patch.coordY)
            ? clampInt(patch.coordY, 14, 86)
            : item.coords.y,
      },
    };
  });

  const cleanClarifiers = (audit.clarifierQuestions ?? [])
    .map((q) => q.trim())
    .filter((q) => q.length >= 3 && q.length <= 80)
    .slice(0, 3);

  const headline = audit.headline?.trim();
  const merged: ComparisonDataset = {
    ...pass1Dataset,
    headline: headline || pass1Dataset.headline,
    clarifierQuestions:
      cleanClarifiers.length > 0
        ? cleanClarifiers
        : pass1Dataset.clarifierQuestions,
    sleeperPick:
      audit.sleeperPick !== undefined
        ? audit.sleeperPick
        : pass1Dataset.sleeperPick,
    recommendation: audit.recommendation ?? pass1Dataset.recommendation,
    items: mergedItems,
  };
  return settleAudit(merged, Boolean(headline));
}
