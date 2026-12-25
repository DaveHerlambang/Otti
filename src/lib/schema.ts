import { z } from "zod";

export const VibeKeySchema = z.enum([
  "balanced",
  "hemat",
  "nyaman",
  "awet",
  "custom",
]);
export type VibeKey = z.infer<typeof VibeKeySchema>;

export const PresetVibeKeySchema = z.enum([
  "balanced",
  "hemat",
  "nyaman",
  "awet",
]);
export type PresetVibeKey = z.infer<typeof PresetVibeKeySchema>;

export const BudgetFitSchema = z.enum(["within", "tight", "over", "unknown"]);
export type BudgetFit = z.infer<typeof BudgetFitSchema>;

export const PersonalRecommendationSchema = z.object({
  prioritySummary: z.string().min(1),
  budgetLabel: z.string().optional(),
  recommendedItemId: z.string().nullable(),
  headline: z.string().min(1),
  reasoning: z.array(z.string().min(1)).min(1).max(4),
  tradeoffNote: z.string().min(1),
  budgetVerdict: z.string().optional(),
  itemScores: z.record(z.string(), z.number().min(0).max(100)),
  itemBudgetFit: z.record(z.string(), BudgetFitSchema).optional(),
  // Computed by code, only for products above the budget
  itemOverBudgetIdr: z.record(z.string(), z.number().positive()).optional(),
});
export type PersonalRecommendation = z.infer<
  typeof PersonalRecommendationSchema
>;

export const InputModeSchema = z.enum(["name", "paste", "photo"]);
export type InputMode = z.infer<typeof InputModeSchema>;

export const RowLabelSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
});
export type RowLabel = z.infer<typeof RowLabelSchema>;

export const GroundingSourceSchema = z.object({
  title: z.string().min(1),
  url: z.string().url(),
  domain: z.string().min(1),
});
export type GroundingSource = z.infer<typeof GroundingSourceSchema>;

export const CategoryKeySchema = z.enum([
  "skincare",
  "gadget",
  "kos",
  "fnb",
  "daily_gear",
  "other",
]);
export type CategoryKey = z.infer<typeof CategoryKeySchema>;

export const CostBreakdownSchema = z.object({
  tagPriceIdr: z.number().nonnegative().optional(),
  netQty: z.number().positive().optional(),
  unit: z.string().max(24).optional(),
  refillPriceIdr: z.number().nonnegative().optional(),
  // Same unit as netQty. Absent means a refill is as big as the first purchase
  refillQty: z.number().positive().optional(),
  oneTimeFeeIdr: z.number().nonnegative().optional(),
  monthlyExtraIdr: z.number().nonnegative().optional(),
  usageMonths: z.number().positive().optional(),
  computedUnitLabel: z.string().optional(),
  costNote: z.string().optional(),
  effectiveCostIdr: z.number().nonnegative().optional(),
  // "monthly" and "total" only exist on datasets saved before v1.3.0
  costBasis: z.enum(["annual", "unit", "monthly", "total"]).optional(),
});
export type CostBreakdown = z.infer<typeof CostBreakdownSchema>;

export const ItemCitationSchema = z.object({
  sourceIndices: z.array(z.number().int().nonnegative()).max(4),
  // True when a source mentions the product. Does not mean its price was checked.
  verified: z.boolean(),
});
export type ItemCitation = z.infer<typeof ItemCitationSchema>;

/** A sentence that Google linked to web pages. Dropped once the audit is done. */
export const ItemEvidenceSchema = z.object({
  text: z.string().min(1).max(400),
  sourceIndices: z.array(z.number().int().nonnegative()).max(4),
});
export type ItemEvidence = z.infer<typeof ItemEvidenceSchema>;

export const CheckAnswerSchema = z.enum(["yes", "partly", "no", "unknown"]);
export type CheckAnswer = z.infer<typeof CheckAnswerSchema>;

/** Answers per question in `CHECKLISTS` (scoring.ts). Scores are computed from these. */
export const ItemChecksSchema = z.record(
  z.string().max(40),
  z.object({
    answer: CheckAnswerSchema,
    reason: z.string().max(160).optional(),
    // Why a "yes" was lowered to "partly": a spec sheet cannot answer a question about
    // real use, and some questions need a fact that the reason does not give
    lowered: z.enum(["spec", "vague"]).optional(),
  })
);
export type ItemChecks = z.infer<typeof ItemChecksSchema>;

export const SleeperPickSchema = z.object({
  name: z.string().min(1),
  approxPrice: z.string().min(1),
  whyBetter: z.string().min(1),
  tradeoff: z.string().optional(),
});
export type SleeperPick = z.infer<typeof SleeperPickSchema>;

export const ProductItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  variantAssumed: z.string().optional(),
  swatch: z.string().min(4),
  tagPrice: z.string().min(1),
  realPrice: z.string().min(1),
  costData: CostBreakdownSchema.optional(),
  citation: ItemCitationSchema.optional(),
  // Sources with a linked sentence that states this price. Empty means unproven
  priceSourceIndices: z.array(z.number().int().nonnegative()).max(3).optional(),
  // Independent sources behind `reality`. Empty means Otti found no proof
  realitySourceIndices: z.array(z.number().int().nonnegative()).max(3).optional(),
  checkedAt: z.string().max(40).optional(),
  // Month of the page behind the price ("2026-09"), only when the AI found one
  priceDate: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  // The user typed this price over Otti's. Never reaches the shared cache
  priceFromUser: z.boolean().optional(),
  // Absent on presets and datasets saved before v1.4.0
  checks: ItemChecksSchema.optional(),
  evidence: z.array(ItemEvidenceSchema).max(4).optional(),
  scores: z.object({
    balanced: z.number().min(0).max(100),
    hemat: z.number().min(0).max(100),
    nyaman: z.number().min(0).max(100),
    awet: z.number().min(0).max(100),
  }),
  coords: z.object({
    x: z.number().min(12).max(90),
    y: z.number().min(14).max(86),
  }),
  vibeLine: z.string().min(1),
  good: z.array(z.string().min(1)).min(1).max(4),
  minus: z.string().min(1),
  longTermIssues: z.string().optional(),
  claim: z.string().min(1),
  reality: z.string().min(1),
  rows: z.record(z.string(), z.string()),
});
export type ProductItem = z.infer<typeof ProductItemSchema>;

export const ComparisonTelemetrySchema = z.object({
  searchQueryCount: z.number().int().nonnegative().optional(),
  groundedItemCount: z.number().int().nonnegative().optional(),
  pricedItemCount: z.number().int().nonnegative().optional(),
  totalTokens: z.number().int().nonnegative().optional(),
});
export type ComparisonTelemetry = z.infer<typeof ComparisonTelemetrySchema>;

export const AuditStatusSchema = z.enum([
  "pending",
  "done",
  "partial",
  "failed",
]);
export type AuditStatus = z.infer<typeof AuditStatusSchema>;

export const ComparisonDatasetSchema = z.object({
  tag: z.string().min(1),
  category: CategoryKeySchema.optional(),
  headline: z.string().min(1),
  variantWarning: z.string().nullable().optional(),
  sleeperPick: SleeperPickSchema.nullable().optional(),
  clarifierQuestions: z.array(z.string().min(3).max(80)).max(3).optional(),
  slots: z.array(z.string()).optional(),
  rowLabels: z.array(RowLabelSchema).min(2).max(7),
  items: z.array(ProductItemSchema).min(2).max(4),
  sources: z.array(GroundingSourceSchema).optional(),
  searchQueries: z.array(z.string()).optional(),
  telemetry: ComparisonTelemetrySchema.optional(),
  // Absent on presets, "Cariin" results and datasets saved before v1.2.0
  auditStatus: AuditStatusSchema.optional(),
  // How `hemat` was ranked. "none" means costs share no basis, so there is no ranking
  costComparison: z.enum(["annual", "unit", "none"]).optional(),
  recommendation: PersonalRecommendationSchema.optional(),
});
export type ComparisonDataset = z.infer<typeof ComparisonDatasetSchema>;

export const UploadedImageSchema = z.object({
  name: z.string(),
  mimeType: z.string(),
  base64: z.string(),
});
export type UploadedImage = z.infer<typeof UploadedImageSchema>;

export const CompareRequestSchema = z.object({
  mode: InputModeSchema,
  presetKey: z.enum(["cushion", "laptop", "kos"]).optional(),
  items: z.array(z.string()).max(4).optional(),
  openUrls: z.array(z.string().url()).max(4).optional(),
  pastedText: z.string().max(6000).optional(),
  images: z.array(UploadedImageSchema).max(4).optional(),
  customPriority: z.string().max(300).optional(),
  maxBudget: z.string().max(80).optional(),
  vipCode: z.string().max(40).optional(),
});
export type CompareRequest = z.infer<typeof CompareRequestSchema>;

export const AddContenderRequestSchema = z.object({
  dataset: ComparisonDatasetSchema,
  candidate: z.string().min(2).max(300),
  vipCode: z.string().max(40).optional(),
});
export type AddContenderRequest = z.infer<typeof AddContenderRequestSchema>;

export interface AddContenderResponse {
  dataset: ComparisonDataset;
  addedItemId: string;
  meta: {
    source: "gemini" | "demo-fallback";
    grounded: boolean;
    latencyMs: number;
    model?: string;
  };
}

export const AuditRequestSchema = z.object({
  dataset: ComparisonDatasetSchema,
  customPriority: z.string().max(300).optional(),
  maxBudget: z.string().max(80).optional(),
  vipCode: z.string().max(40).optional(),
});

export const ShareRequestSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("compare"),
    names: z.array(z.string().max(300)).min(2).max(4),
    priority: z.string().max(300).optional(),
    budget: z.string().max(80).optional(),
  }),
  z.strictObject({
    kind: z.literal("discover"),
    query: z.string().max(400),
    budget: z.string().max(80).optional(),
  }),
]);

export const ReportCardRequestSchema = z.strictObject({
  dataset: ComparisonDatasetSchema,
});

export const ShareVoteRequestSchema = z.strictObject({
  choice: z.number().int().min(0).max(3),
});

export interface ShareVotes {
  /** Index of the product this device picked, or null before voting. */
  choice: number | null;
  /** Votes per product. Hidden until this device has voted. */
  counts: number[] | null;
}

export const FollowUpTurnSchema = z.object({
  role: z.enum(["user", "otti"]),
  text: z.string().min(1).max(1200),
});
export type FollowUpTurn = z.infer<typeof FollowUpTurnSchema>;

export const AskFollowUpRequestSchema = z.object({
  dataset: ComparisonDatasetSchema,
  question: z.string().min(3).max(300),
  history: z.array(FollowUpTurnSchema).max(6).optional(),
  vipCode: z.string().max(40).optional(),
});
export type AskFollowUpRequest = z.infer<typeof AskFollowUpRequestSchema>;

export interface AskFollowUpResponse {
  answer: string;
  suggestedPickId: string | null;
  remainingTurns: number;
  meta: {
    source: "gemini" | "demo-fallback";
    latencyMs: number;
    model?: string;
  };
}

export const DiscoverRequestSchema = z.object({
  query: z.string().min(3).max(400),
  customPriority: z.string().max(300).optional(),
  maxBudget: z.string().max(80).optional(),
  vipCode: z.string().max(40).optional(),
});
export type DiscoverRequest = z.infer<typeof DiscoverRequestSchema>;

export const RecommendRequestSchema = z.object({
  dataset: ComparisonDatasetSchema,
  customPriority: z.string().max(300).optional(),
  maxBudget: z.string().max(80).optional(),
  vipCode: z.string().max(40).optional(),
});
export type RecommendRequest = z.infer<typeof RecommendRequestSchema>;

export interface RecommendResponse {
  recommendation: PersonalRecommendation;
  meta: {
    source: "gemini" | "demo-fallback";
    latencyMs: number;
    model?: string;
  };
}

export interface QuotaStatus {
  remaining: number;
  limit: number;
  globalRemaining: number;
  globalLimit: number;
  isVip: boolean;
  storageBackend: "firestore" | "memory";
}

export interface CompareMeta {
  source: "preset" | "cache" | "gemini" | "demo-fallback";
  cached: boolean;
  grounded: boolean;
  latencyMs: number;
  model?: string;
  quota: QuotaStatus;
}

export interface CompareResponse {
  dataset: ComparisonDataset;
  meta: CompareMeta;
}
