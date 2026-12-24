import type {
  ComparisonDataset,
  CostBreakdown,
  GroundingSource,
  PersonalRecommendation,
  ProductItem,
  SleeperPick,
} from "./schema";
import { applyCostMetrics } from "./cost.ts";
import {
  attachEvidence,
  pickRealitySources,
  type RawGroundingSupport,
} from "./evidence.ts";

/**
 * Merges a newly researched contender into an existing comparison dataset:
 * - Deduplicates `id` and appends with a fresh swatch
 * - Merges new `sources` without shifting existing items' citation indices
 * - Re-ranks costs (`hemat` + `coords.x`) across all items
 */
export function mergeContenderIntoDataset(params: {
  dataset: ComparisonDataset;
  newItem: ProductItem;
  newSources: GroundingSource[];
  newSupports: RawGroundingSupport[];
  rawChunkIndexToNewSourceIndex: Map<number, number>;
  newSearchQueries?: string[];
  swatch: string;
  checkedAt: string;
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

  const [linkedItem] = attachEvidence({
    items: [candidateItem],
    sources: mergedSources,
    supports: newSupports,
    rawChunkIndexToSourceIndex: remappedRawChunks,
    checkedAt: params.checkedAt,
    otherNames: dataset.items.map((it) => it.name),
  });
  // Its claim was written in the same call as the search, so nothing ties it to a source
  const citedNewItem: ProductItem = {
    ...linkedItem,
    realitySourceIndices: isItemAudited(linkedItem) ? [] : undefined,
    // Only an audit that still has to be repeated needs the sentences
    evidence:
      dataset.auditStatus && dataset.auditStatus !== "done"
        ? linkedItem.evidence
        : undefined,
  };

  const mergedQueries = Array.from(
    new Set([...(dataset.searchQueries ?? []), ...newSearchQueries])
  ).slice(0, 12);

  return {
    addedItemId: safeId,
    dataset: applyCostMetrics({
      ...dataset,
      items: [...dataset.items, citedNewItem],
      sources: mergedSources,
      searchQueries: mergedQueries,
      // Clear stale personal recommendation since contenders changed
      recommendation: undefined,
    }),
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
  /** Source numbers as shown to the user, starting at 1. */
  realitySources?: number[];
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
  const isDone = allAudited && hasVerdict;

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
      // A repeated audit still needs the sentences, a finished one must not keep them
      if (isDone) delete next.evidence;
      return next;
    }),
    auditStatus:
      isDone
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
    good: good.length > 0 ? good : ["Otti belum nemu kelebihannya"],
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
 * strictly positive fields (`netQty`, `refillQty`, `usageMonths`). Computed fields are
 * dropped, because only `cost.ts` may write them.
 */
export function sanitizeCostData(raw: unknown): CostBreakdown | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const out: CostBreakdown = {};

  const assignNonNeg = (
    key: "tagPriceIdr" | "refillPriceIdr" | "monthlyExtraIdr" | "oneTimeFeeIdr"
  ) => {
    const val = obj[key];
    if (typeof val === "number" && Number.isFinite(val) && val >= 0) {
      out[key] = val;
    }
  };

  const assignPositive = (key: "netQty" | "usageMonths" | "refillQty") => {
    const val = obj[key];
    if (typeof val === "number" && Number.isFinite(val) && val > 0) {
      out[key] = val;
    }
  };

  assignNonNeg("tagPriceIdr");
  assignPositive("netQty");
  assignNonNeg("refillPriceIdr");
  assignNonNeg("monthlyExtraIdr");
  assignPositive("refillQty");
  assignNonNeg("oneTimeFeeIdr");
  assignPositive("usageMonths");

  if (typeof obj.unit === "string") {
    const trimmed = obj.unit.trim().slice(0, 24);
    if (trimmed.length > 0) out.unit = trimmed;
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
      realitySourceIndices: patch.reality?.trim()
        ? pickRealitySources(item, patch.realitySources, pass1Dataset.sources ?? [])
        : item.realitySourceIndices,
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
