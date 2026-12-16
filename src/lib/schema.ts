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

export const ProductItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  swatch: z.string().min(4),
  tagPrice: z.string().min(1),
  realPrice: z.string().min(1),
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
  claim: z.string().min(1),
  reality: z.string().min(1),
  rows: z.record(z.string(), z.string()),
});
export type ProductItem = z.infer<typeof ProductItemSchema>;

export const ComparisonDatasetSchema = z.object({
  tag: z.string().min(1),
  headline: z.string().min(1),
  slots: z.array(z.string()).optional(),
  rowLabels: z.array(RowLabelSchema).min(2).max(7),
  items: z.array(ProductItemSchema).min(2).max(4),
  sources: z.array(GroundingSourceSchema).optional(),
  searchQueries: z.array(z.string()).optional(),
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
  pastedText: z.string().max(6000).optional(),
  images: z.array(UploadedImageSchema).max(4).optional(),
  customPriority: z.string().max(300).optional(),
  maxBudget: z.string().max(80).optional(),
  vipCode: z.string().max(40).optional(),
});
export type CompareRequest = z.infer<typeof CompareRequestSchema>;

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
