import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PRESET_DATASETS } from "./presets.ts";
import { ShareRequestSchema } from "./schema.ts";
import {
  buildPrefillHash,
  buildShareDocument,
  cleanShareText,
  parsePrefillHash,
  readShareDocument,
  toShareCard,
} from "./share-card.ts";

const NOW = Date.parse("2026-12-23T00:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const card = {
  kind: "compare" as const,
  names: ["LG C3", "Samsung S90C"],
  priority: "Buat ruangan terang",
  budget: "15 jt",
};

describe("share links", () => {
  it("rejects results and any other extra field", () => {
    const dataset = PRESET_DATASETS.laptop;
    assert.equal(ShareRequestSchema.safeParse(card).success, true);
    for (const body of [
      { dataset },
      { ...card, dataset },
      { ...card, verified: true },
      { kind: "discover", query: "keyboard tactile", names: ["A1", "B2"] },
      { ...card, names: ["Satu aja"] },
    ]) {
      assert.equal(ShareRequestSchema.safeParse(body).success, false);
    }
  });

  it("strips URLs, control characters and excess length", () => {
    assert.equal(
      cleanShareText("LG C3 https://evil.example/x?y=1  shopee.co.id/abc\u202e\n TV", 80),
      "LG C3 TV"
    );
    assert.equal(cleanShareText("max Rp 1.5 jt", 40), "max Rp 1.5 jt");
    assert.equal(cleanShareText("a".repeat(500), 80).length, 80);
    assert.equal(cleanShareText({ name: "x" }, 80), "");
    assert.equal(
      toShareCard({ kind: "compare", names: ["LG C3", "https://shp.ee/x"] }),
      null
    );
  });

  it("stores inputs only and expires after 90 days", () => {
    const document = buildShareDocument("abc12345", card, NOW);
    assert.deepEqual(Object.keys(document).sort(), [
      "card",
      "createdAt",
      "expiresAt",
      "id",
      "isShared",
    ]);
    assert.deepEqual(
      readShareDocument("abc12345", document, NOW + 89 * DAY)?.names,
      card.names
    );
    assert.equal(readShareDocument("abc12345", document, NOW + 91 * DAY), null);
  });

  it("reduces links from before v1.2.0 to product names", () => {
    const legacy = {
      id: "old12345",
      isShared: true,
      createdAt: "2026-12-20T00:00:00.000Z",
      dataset: PRESET_DATASETS.laptop,
    };
    assert.deepEqual(readShareDocument("old12345", legacy, NOW + 400 * DAY), {
      kind: "compare",
      names: PRESET_DATASETS.laptop.items.map((it) => it.name),
      priority: undefined,
      budget: undefined,
      id: "old12345",
      createdAt: "2026-12-20T00:00:00.000Z",
      expiresAt: null,
    });
    assert.equal(readShareDocument("x", { dataset: {} }, NOW), null);
    assert.equal(readShareDocument("x", undefined, NOW), null);
  });

  it("round-trips the prefilled form through the URL hash", () => {
    const tricky = { ...card, names: ["A&B #1 = 50%", "C+D"] };
    assert.deepEqual(parsePrefillHash(buildPrefillHash(tricky)), tricky);
    assert.equal(parsePrefillHash("#sources-panel"), null);
    assert.equal(parsePrefillHash("#adu?name=cuma-satu"), null);
  });
});
