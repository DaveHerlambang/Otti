import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AiTimeoutError, callAi } from "./ai-call.ts";

const LIMITS = { timeoutMs: 5_000, totalMs: 10_000 };
const httpError = (status: number) => Object.assign(new Error("http"), { status });

/** Plays one step per attempt and reports how many attempts were made. */
async function play(steps: Array<string | Error>, limits = LIMITS) {
  let attempts = 0;
  const result = await callAi(
    async () => {
      const step = steps[attempts++];
      if (step instanceof Error) throw step;
      return { text: step };
    },
    limits,
    1
  ).then(
    (res) => res.text,
    (err: unknown) => err
  );
  return { attempts, result };
}

describe("callAi", () => {
  it("retries once on transient errors and empty replies", async () => {
    for (const first of [httpError(503), httpError(429), new TypeError("fetch failed"), ""]) {
      assert.deepEqual(await play([first, "ok"]), { attempts: 2, result: "ok" });
    }
  });

  it("gives up after the second failure", async () => {
    const last = httpError(503);
    assert.deepEqual(await play([httpError(503), last, "ok"]), { attempts: 2, result: last });
  });

  it("does not pay twice for errors a retry cannot fix", async () => {
    const err = httpError(400);
    assert.deepEqual(await play([err, "ok"]), { attempts: 1, result: err });
  });

  it("does not retry when the stage has no time left", async () => {
    const { attempts } = await play([httpError(503), "ok"], { timeoutMs: 500, totalMs: 500 });
    assert.equal(attempts, 1);
  });

  it("stops a slow call with a timeout error and no retry", async () => {
    let attempts = 0;
    await assert.rejects(
      callAi(
        (signal) => {
          attempts++;
          return new Promise((_, reject) => {
            const keepAlive = setTimeout(() => {}, 5_000);
            signal.addEventListener("abort", () => {
              clearTimeout(keepAlive);
              reject(new DOMException("aborted", "AbortError"));
            });
          });
        },
        { timeoutMs: 30, totalMs: 10_000 }
      ),
      AiTimeoutError
    );
    assert.equal(attempts, 1);
  });
});
