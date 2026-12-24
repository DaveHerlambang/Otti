import assert from "node:assert/strict";
import { it } from "node:test";
import { AiTimeoutError } from "./ai-call.ts";
import { describeError, formatRequestLog } from "./request-log.ts";
import { ProductItemSchema } from "./schema.ts";
import { makeDataset, makeItem } from "./test-item.ts";

it("logs measurements but no input, sources or search text", () => {
  const dataset = makeDataset([makeItem({ name: "RAHASIA" })], {
    headline: "RAHASIA",
    searchQueries: ["harga RAHASIA"],
    sources: [{ title: "RAHASIA", url: "https://rahasia.example", domain: "rahasia.example" }],
    telemetry: { searchQueryCount: 4, totalTokens: 9000, pricedItemCount: 1 },
    auditStatus: "done",
  });
  const line = formatRequestLog({ route: "stream", status: 200, ms: 12, dataset });
  assert.ok(!/rahasia/i.test(line));
  const parsed = JSON.parse(line);
  assert.equal(parsed.queries, 4);
  assert.equal(parsed.auditStatus, "done");
  // Adding a product must not report the usage of the original comparison again
  const usage = { queries: 2, tokens: 300 };
  const added = JSON.parse(formatRequestLog({ route: "add", status: 200, ms: 1, dataset, usage }));
  assert.deepEqual([added.queries, added.tokens], [2, 300]);
});

it("names errors without quoting them", () => {
  assert.deepEqual(describeError(new AiTimeoutError(1000)), { kind: "timeout" });
  assert.deepEqual(describeError(Object.assign(new Error("RAHASIA"), { status: 429 })), {
    kind: "ai_http",
    detail: "429",
  });
  let syntaxError: unknown;
  try {
    JSON.parse("RAHASIA");
  } catch (err) {
    syntaxError = err;
  }
  assert.deepEqual(describeError(syntaxError), { kind: "bad_json" });

  const zod = ProductItemSchema.safeParse(
    makeItem({ coords: { x: 5, y: 40 }, rows: { "nama rahasia": 3 as unknown as string } })
  );
  const { kind, detail } = describeError(zod.error);
  assert.equal(kind, "bad_shape");
  assert.match(detail ?? "", /coords\.x:too_small/);
  assert.ok(!/rahasia/.test(detail ?? ""));
});
