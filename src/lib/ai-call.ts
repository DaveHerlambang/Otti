export class AiTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`AI call stopped after ${Math.round(timeoutMs / 1000)}s`);
    this.name = "AiTimeoutError";
  }
}

export interface AiCallLimits {
  /** Longest a single attempt may run. */
  timeoutMs: number;
  /** Longest both attempts together may run, so a stage fits in `maxDuration`. */
  totalMs: number;
}

const TRANSIENT_STATUS = new Set([408, 429, 500, 502, 503, 504]);

function isTransientError(err: unknown): boolean {
  const status = (err as { status?: unknown } | null)?.status;
  if (typeof status === "number") return TRANSIENT_STATUS.has(status);
  // `fetch` reports dropped connections as a TypeError
  return err instanceof TypeError;
}

/**
 * Runs an AI call with a time limit and at most one retry. Only transient errors and
 * empty replies are retried: a retry can pay for Google Search again, and a call that
 * timed out would likely time out twice.
 */
export async function callAi<T extends { text?: string }>(
  run: (signal: AbortSignal) => Promise<T>,
  limits: AiCallLimits,
  retryDelayMs = 800
): Promise<T & { text: string }> {
  const startedAt = Date.now();

  for (let attempt = 1; ; attempt++) {
    const remainingMs = limits.totalMs - (Date.now() - startedAt);
    const timeoutMs = Math.min(limits.timeoutMs, remainingMs);
    const signal = AbortSignal.timeout(Math.max(1, timeoutMs));
    let failure: unknown;

    try {
      const response = await run(signal);
      if (response.text) return response as T & { text: string };
      failure = new Error("Empty response from Gemini API");
    } catch (err) {
      if (signal.aborted) throw new AiTimeoutError(timeoutMs);
      if (!isTransientError(err)) throw err;
      failure = err;
    }

    const canRetry =
      attempt === 1 &&
      limits.totalMs - (Date.now() - startedAt) > retryDelayMs + 1000;
    if (!canRetry) throw failure;
    const { name, status } = failure as Error & { status?: number };
    console.warn("[Otti] AI call failed, retrying once:", name, status ?? "");
    await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
  }
}
