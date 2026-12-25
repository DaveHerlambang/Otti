import type {
  CategoryKey,
  CheckAnswer,
  ComparisonDataset,
  ItemChecks,
  ProductItem,
} from "./schema";
import { checkBpomList } from "./bpom.ts";
import { applyCostMetrics } from "./cost.ts";
import { extractNameWords, textHasWord } from "./source-match.ts";

/** One yes/no question. "Yes" is always the good answer. */
export interface CheckDefinition {
  key: string;
  label: string;
  dimension: "nyaman" | "awet";
  weight: number;
  /** Only people who used the product can answer this. A spec sheet earns "partly". */
  needsReview: boolean;
  /** What the AI must have found before it may answer "yes". */
  yesWhen?: string;
  /** What the reason for a "yes" must contain, so the AI cannot skip `yesWhen`. */
  proof?: RegExp;
}

const check = (
  key: string,
  label: string,
  dimension: CheckDefinition["dimension"],
  options: Partial<Pick<CheckDefinition, "weight" | "needsReview" | "yesWhen" | "proof">> = {}
): CheckDefinition => ({ key, label, dimension, weight: 1, needsReview: false, ...options });

const NO_COMPLAINTS =
  "ada review pemakaian 3 bulan atau lebih yang bilang masih awet. Gak nemu keluhan = tidak tahu";
const SERVICE_PROOF =
  "ada angka atau kejadian nyata, misal lama janji update atau klaim yang lancar. Cuma punya service center = sebagian";

export const CHECKLISTS: Record<CategoryKey, CheckDefinition[]> = {
  skincare: [
    check("minim_iritasi", "Jarang ada laporan iritasi atau breakout", "nyaman", {
      weight: 2,
      needsReview: true,
    }),
    check("tekstur", "Tekstur dan finish-nya nyaman seharian", "nyaman", {
      needsReview: true,
    }),
    check("hasil", "Hasilnya kerasa setelah dipakai rutin", "awet", {
      weight: 2,
      needsReview: true,
    }),
    check("bahan_jelas", "Bahan aktif dan kadarnya jelas", "awet", {
      yesWhen: "kadar (%) bahan aktif utamanya disebut",
      proof: /\d\s*%/,
    }),
    check("kemasan", "Kemasannya awet dan jaga isinya", "awet"),
  ],
  gadget: [
    check("performa", "Performanya lancar buat harian", "nyaman", {
      weight: 2,
      needsReview: true,
    }),
    check("layar_kontrol", "Layar, suara, atau kontrolnya enak dipakai", "nyaman", {
      needsReview: true,
    }),
    check("daya", "Baterai atau konsumsi dayanya aman", "nyaman", {
      needsReview: true,
    }),
    check("garansi_resmi", "Ada garansi resmi Indonesia", "awet", {
      weight: 2,
      yesWhen: "lama garansi dan penanggungnya di Indonesia disebut",
      proof: /\d/,
    }),
    check("minim_keluhan", "Jarang ada keluhan berulang setelah 3–6 bulan", "awet", {
      weight: 2,
      needsReview: true,
      yesWhen: NO_COMPLAINTS,
      proof: /bulan|tahun/i,
    }),
    check("servis", "Servis, sparepart, atau update-nya terjamin", "awet", {
      yesWhen: SERVICE_PROOF,
      proof: /\d|klaim|update|sparepart/i,
    }),
  ],
  kos: [
    check("kamar_lega", "Kamarnya lega dan gak pengap", "nyaman", {
      weight: 2,
    }),
    check("akses", "Lokasinya gampang buat harian", "nyaman"),
    check("fasilitas", "Fasilitas intinya lengkap", "nyaman"),
    check("aman", "Keamanan dan aturannya jelas", "awet", {
      weight: 2,
    }),
    check("biaya_tetap", "Biaya bulanannya gak gampang berubah", "awet"),
    check("kontrak_fleksibel", "Bisa keluar tanpa rugi besar", "awet"),
  ],
  fnb: [
    check("rasa", "Rasanya banyak yang cocok", "nyaman", {
      weight: 2,
      needsReview: true,
    }),
    check("praktis", "Praktis disimpan dan dikonsumsi", "nyaman"),
    check("konsisten", "Kualitasnya konsisten", "awet", {
      weight: 2,
      needsReview: true,
    }),
    check("kandungan_jelas", "Kandungannya jelas", "awet", {
      yesWhen: "angka kandungannya disebut",
    }),
    check("tahan_simpan", "Tahan disimpan", "awet", {
      yesWhen: "lama simpannya disebut",
    }),
  ],
  daily_gear: [
    check("nyaman_dipakai", "Nyaman dipakai tiap hari", "nyaman", {
      weight: 2,
      needsReview: true,
    }),
    check("gampang_dirawat", "Gampang dibersihin dan dirawat", "nyaman"),
    check("bahan_kuat", "Bahannya kuat", "awet", {
      weight: 2,
      needsReview: true,
    }),
    check("minim_keluhan", "Jarang ada keluhan berulang setelah 3–6 bulan", "awet", {
      weight: 2,
      needsReview: true,
      yesWhen: NO_COMPLAINTS,
      proof: /bulan|tahun/i,
    }),
    check("garansi_retur", "Garansi atau returnya jelas", "awet", {
      yesWhen: "lama garansi atau syarat returnya disebut",
    }),
  ],
  other: [
    check("sesuai_fungsi", "Fungsinya sesuai kebutuhan", "nyaman", {
      weight: 2,
      needsReview: true,
    }),
    check("gampang_dipakai", "Gampang dipakai", "nyaman", {
      needsReview: true,
    }),
    check("tahan_lama", "Tahan lama", "awet", {
      weight: 2,
      needsReview: true,
    }),
    check("minim_keluhan", "Jarang ada keluhan berulang", "awet", {
      weight: 2,
      needsReview: true,
      yesWhen: NO_COMPLAINTS,
      proof: /bulan|tahun/i,
    }),
    check("dukungan", "Garansi atau layanannya jelas", "awet", {
      yesWhen: "lama garansi atau cara klaimnya disebut",
    }),
  ],
};

// Categories that share a question also share its rules
const DEFINITIONS_BY_KEY = new Map(
  Object.values(CHECKLISTS)
    .flat()
    .map((def) => [def.key, def])
);

export const ANSWER_LABELS: Record<CheckAnswer, string> = {
  yes: "Ya",
  partly: "Sebagian",
  no: "Tidak",
  unknown: "Belum tau",
};

const ANSWER_POINTS: Record<CheckAnswer, number> = {
  yes: 95,
  partly: 65,
  // Unknown sits in the middle: missing data is no proof of quality, nor of a problem
  unknown: 50,
  no: 25,
};
const BALANCED_WEIGHTS = { hemat: 0.35, nyaman: 0.35, awet: 0.3 };

/** Scores closer than this say nothing about which product is better. */
export const TIGHT_MARGIN = 5;
/** Nothing on BPOM's list may win, no matter how cheap or loved it is. */
export const BPOM_LISTED_MAX_SCORE = 20;

/** Reads the AI's "ya: garansi 1 tahun [spek]" answers. Anything unclear counts as unknown. */
export function parseChecks(raw: unknown): ItemChecks {
  const checks: ItemChecks = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return checks;
  for (const [key, value] of Object.entries(raw).slice(0, 10)) {
    if (typeof value !== "string") continue;
    const match = value.trim().match(/^(ya|sebagian|tidak\s+tahu|tidak)\b[\s:.,–-]*([\s\S]*)$/i);
    const word = match?.[1].toLowerCase().replace(/\s+/, " ");
    const answer: CheckAnswer =
      word === "ya" ? "yes" : word === "sebagian" ? "partly" : word === "tidak" ? "no" : "unknown";
    const [, text = "", source] =
      (match?.[2] ?? "").trim().match(/^([\s\S]*?)\s*(?:[[(](review|spek)[\])])?[.\s]*$/i) ?? [];
    const reason = text.trim().slice(0, 160);
    const def = DEFINITIONS_BY_KEY.get(key);
    const lowered =
      answer !== "yes"
        ? undefined
        : def?.needsReview && source?.toLowerCase() !== "review"
          ? ("spec" as const)
          : def?.proof && !def.proof.test(reason)
            ? ("vague" as const)
            : undefined;
    if (answer === "unknown" || !reason) {
      // A bare "ya" is a guess, so it earns nothing
      checks[key.slice(0, 40)] = { answer: "unknown" };
    } else if (lowered) {
      checks[key.slice(0, 40)] = { answer: "partly", reason, lowered };
    } else {
      checks[key.slice(0, 40)] = { answer, reason };
    }
  }
  return checks;
}

function scoreDimension(
  definitions: CheckDefinition[],
  checks: ItemChecks,
  dimension: CheckDefinition["dimension"]
): number {
  const relevant = definitions.filter((def) => def.dimension === dimension);
  const total = relevant.reduce((sum, def) => sum + def.weight, 0);
  const points = relevant.reduce(
    (sum, def) => sum + def.weight * ANSWER_POINTS[checks[def.key].answer],
    0
  );
  return Math.round(points / total);
}

/**
 * Turns checklist answers into scores. Datasets without a checklist (presets and results
 * from before v1.4.0) keep their own scores, because the two scales do not mix.
 */
export function applyScores(dataset: ComparisonDataset): ComparisonDataset {
  const definitions = CHECKLISTS[dataset.category ?? "other"];
  const hasCost = dataset.costComparison !== "none";
  const hasChecks = dataset.items.every((item) => item.checks);

  const items = dataset.items.map((item) => {
    let next = item;
    if (hasChecks) {
      const checks: ItemChecks = Object.fromEntries(
        definitions.map((def) => [def.key, item.checks![def.key] ?? { answer: "unknown" }])
      );
      const nyaman = scoreDimension(definitions, checks, "nyaman");
      const awet = scoreDimension(definitions, checks, "awet");
      const { hemat } = item.scores;
      const w = BALANCED_WEIGHTS;
      const balanced = hasCost
        ? hemat * w.hemat + nyaman * w.nyaman + awet * w.awet
        : (nyaman * w.nyaman + awet * w.awet) / (w.nyaman + w.awet);
      next = {
        ...item,
        checks,
        scores: { balanced: Math.round(balanced), hemat, nyaman, awet },
        // On the map a small y is better: 95 points lands near the top, 25 near the bottom
        coords: { ...item.coords, y: Math.round(100 - ((nyaman + awet) / 2) * 0.84) },
      };
    }
    if (checkBpomList(item.name, dataset.category).result !== "listed") return next;
    const cap = (score: number) => Math.min(score, BPOM_LISTED_MAX_SCORE);
    const { balanced, hemat, nyaman, awet } = next.scores;
    return {
      ...next,
      scores: { balanced: cap(balanced), hemat: cap(hemat), nyaman: cap(nyaman), awet: cap(awet) },
      coords: { ...next.coords, y: 82 },
    };
  });
  return { ...dataset, items };
}

/** Costs first, because the overall score builds on them. */
export function applyMetrics(dataset: ComparisonDataset): ComparisonDataset {
  return applyScores(applyCostMetrics(dataset));
}

export interface Ranking {
  ranked: ProductItem[];
  /** Everyone too close to first place to call, or empty when there is a clear winner. */
  tied: ProductItem[];
}

export function rankItems(
  items: ProductItem[],
  scoreOf: (item: ProductItem) => number = (item) => item.scores.balanced
): Ranking {
  const ranked = [...items].sort((a, b) => scoreOf(b) - scoreOf(a));
  const close = ranked.filter((item) => scoreOf(ranked[0]) - scoreOf(item) < TIGHT_MARGIN);
  return { ranked, tied: close.length > 1 ? close : [] };
}

function joinNames(items: ProductItem[]): string {
  const names = items.map((item) => item.name);
  return names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} dan ${names[names.length - 1]}`;
}

export function composeHeadline(items: ProductItem[]): string {
  const { ranked, tied } = rankItems(items);
  return tied.length > 0
    ? `Beda tipis: ${joinNames(tied)}. Pilih sesuai prioritas kamu ya`
    : `${ranked[0].name} unggul dengan skor ${ranked[0].scores.balanced}`;
}

/** Words in this product's name that no other product here has. */
function distinctiveWords(item: ProductItem, items: ProductItem[]): string[] {
  const others = new Set(
    items.filter((it) => it !== item).flatMap((it) => extractNameWords(it.name))
  );
  return extractNameWords(item.name).filter((word) => !others.has(word));
}

/** Whether the text names `item` apart from the other products. */
export function namesItem(text: string, item: ProductItem, items: ProductItem[]): boolean {
  return distinctiveWords(item, items).some((word) => textHasWord(word, text));
}

/** Whether the headline names a product other than the one shown first. */
export function headlineNamesOther(headline: string, ranked: ProductItem[]): boolean {
  return ranked.slice(1).some((item) => namesItem(headline, item, ranked));
}

/** Whether part of the headline calls one product cheap while another one costs less. */
function praisesWrongPrice(headline: string, items: ProductItem[]): boolean {
  const best = Math.max(...items.map((item) => item.scores.hemat));
  return headline.split(/[,:;.!?]|\b(?:tapi|tetapi|sedangkan|sementara|atau)\b/i).some((part) => {
    if (!/\b(?:hemat|murah|irit)/i.test(part)) return false;
    const named = items.filter((item) => namesItem(part, item, items));
    return named.length === 1 && named[0].scores.hemat < best;
  });
}

/**
 * Keeps the AI's headline only if it cannot contradict the ranking or the costs: it names
 * no product but the winner, or says it is close when it is.
 */
export function alignHeadline(headline: string, items: ProductItem[]): string {
  const { ranked, tied } = rankItems(items);
  const isTie = tied.length > 0;
  if (praisesWrongPrice(headline, items)) return composeHeadline(items);
  if (isTie && /beda tipis/i.test(headline)) return headline;

  const [winner, ...losers] = ranked;
  const namesLoser = losers.some((item) => namesItem(headline, item, items));
  const namesWinner = namesItem(headline, winner, items);
  // "iPhone 17 menang" next to a winning "iPhone 17 Pro" shares words with both
  const namesSomething = items.some((item) =>
    extractNameWords(item.name).some((word) => /\d/.test(word) && textHasWord(word, headline))
  );
  const isVague =
    !namesWinner && namesSomething && distinctiveWords(winner, items).length > 0;
  const declaresWinner = namesWinner || /menang|unggul|juara/i.test(headline);
  return namesLoser || isVague || (isTie && declaresWinner)
    ? composeHeadline(items)
    : headline;
}

/** The checklist as prompt text, so the questions live in one place. */
export function describeChecklists(): string {
  return Object.entries(CHECKLISTS)
    .map(([category, definitions]) => {
      const questions = definitions.map(
        (def) =>
          `    "${def.key}": ${def.label}?${def.needsReview ? " [butuh review]" : ""}` +
          (def.yesWhen ? ` "ya" hanya kalau ${def.yesWhen}.` : "")
      );
      return [`  - ${category}:`, ...questions].join("\n");
    })
    .join("\n");
}
