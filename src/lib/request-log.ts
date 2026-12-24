import type { ComparisonDataset } from "./schema";
import { AiTimeoutError } from "./ai-call.ts";

export interface RequestLog {
  route: "stream" | "discover" | "add" | "audit" | "recommend" | "ask";
  status: number;
  ms: number;
  source?: string;
  cacheHit?: boolean;
  researchMs?: number;
  auditMs?: number;
  dataset?: ComparisonDataset;
  /** What this request itself used, when the dataset only knows about earlier ones. */
  usage?: { queries: number; tokens: number };
  error?: unknown;
}

/**
 * Names an error without its message, because messages can quote user input or search
 * results. Zod issues only carry field names and rule codes.
 */
export function describeError(err: unknown): { kind: string; detail?: string } {
  if (err instanceof AiTimeoutError) return { kind: "timeout" };
  if (err instanceof SyntaxError) return { kind: "bad_json" };
  if (!(err instanceof Error)) return { kind: "unknown" };

  const { issues, status } = err as Error & { issues?: unknown; status?: unknown };
  if (Array.isArray(issues)) {
    const detail = issues
      .slice(0, 5)
      .map((issue: { path?: PropertyKey[]; code?: string }) => {
        const path = (issue.path ?? []).map(String);
        // Keys below these fields are written by the AI and may hold product names
        const keyedAt = path.findIndex((part) => /^(?:rows|item[A-Z]\w*)$/.test(part));
        if (keyedAt >= 0) path.splice(keyedAt + 1, Infinity, "*");
        return `${path.join(".")}:${issue.code}`;
      })
      .join(",");
    return { kind: "bad_shape", detail };
  }
  if (typeof status === "number") return { kind: "ai_http", detail: String(status) };
  return { kind: "other", detail: err.name };
}

/** One line per request, without user input, IP addresses or search results. */
export function formatRequestLog(entry: RequestLog): string {
  const { dataset, error, usage, ...rest } = entry;
  const failure = error === undefined ? undefined : describeError(error);
  return JSON.stringify({
    event: "otti_request",
    ...rest,
    items: dataset?.items.length,
    queries: usage?.queries ?? dataset?.telemetry?.searchQueryCount,
    tokens: usage?.tokens ?? dataset?.telemetry?.totalTokens,
    groundedItems: dataset?.telemetry?.groundedItemCount,
    pricedItems: dataset?.telemetry?.pricedItemCount,
    auditStatus: dataset?.auditStatus,
    costComparison: dataset?.costComparison,
    errorKind: failure?.kind,
    errorDetail: failure?.detail,
  });
}

export function logRequest(entry: RequestLog): void {
  if (entry.error === undefined) {
    console.log(formatRequestLog(entry));
    return;
  }
  console.error(formatRequestLog(entry));
  // The full error may quote user input, so it stays on the developer's own machine
  if (process.env.NODE_ENV !== "production") console.error(entry.error);
}
