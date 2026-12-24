import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  attachEvidence,
  CLAIM_NOT_FOUND,
  dropInventedClaims,
  isSellerSource,
  pickRealitySources,
} from "./evidence.ts";
import { makeItem } from "./test-item.ts";

const sources = [
  { title: "tokopedia.com", url: "https://x.example/1", domain: "tokopedia.com" },
  { title: "Review Galaxy A55", url: "https://x.example/2", domain: "gsmarena.com" },
  { title: "samsung.com", url: "https://x.example/3", domain: "samsung.com" },
];
const map = new Map([[0, 0], [1, 1], [2, 2]]);
const a55 = makeItem({
  id: "a55",
  name: "Samsung Galaxy A55",
  tagPrice: "Rp 5.999.000",
  costData: { tagPriceIdr: 5_999_000 },
});
const a35 = makeItem({
  id: "a35",
  name: "Samsung Galaxy A35",
  tagPrice: "Rp 4.499.000",
  costData: { tagPriceIdr: 4_499_000 },
});
const attach = (texts: string[], items = [a55, a35], otherNames?: string[]) =>
  attachEvidence({
    items,
    sources,
    supports: texts.map((text, idx) => ({ text, chunkIndices: [idx] })),
    rawChunkIndexToSourceIndex: map,
    checkedAt: "2026-12-24T00:00:00.000Z",
    otherNames,
  });

describe("price evidence", () => {
  it("accepts a price only when a linked sentence states it for that product", () => {
    const [first, second] = attach([
      "Samsung Galaxy A55 dijual Rp 5.999.000 di toko resmi.",
      "Samsung Galaxy A35 layarnya 120Hz.",
    ]);
    assert.deepEqual(first.priceSourceIndices, [0]);
    assert.deepEqual(second.citation?.sourceIndices, [1]);
    assert.deepEqual(second.priceSourceIndices, []);
    assert.equal(first.checkedAt, "2026-12-24T00:00:00.000Z");
  });

  it("rejects a different price and another model's price", () => {
    const wrong = { ...a55, tagPrice: "Rp 3.000.000", costData: { tagPriceIdr: 3_000_000 } };
    const [item] = attach(["Samsung Galaxy A55 dijual Rp 5.999.000."], [wrong]);
    assert.deepEqual(item.citation?.sourceIndices, [0]);
    assert.deepEqual(item.priceSourceIndices, []);
    const [other] = attach(["Samsung Galaxy A35 dijual Rp 5.999.000."]);
    assert.deepEqual(other.priceSourceIndices, []);
  });

  it("links no pages to a product that was not found", () => {
    const missing = { ...a55, tagPrice: "Harga gak ketemu", costData: undefined };
    const [item] = attach(["Samsung Galaxy A55 gak ketemu di pencarian."], [missing]);
    assert.deepEqual(item.citation, { sourceIndices: [], verified: false });
    assert.deepEqual(item.evidence, []);
  });

  it("does not guess whose price it is when a sentence names two products", () => {
    const text = "Samsung Galaxy A55 Rp 5.999.000, sedangkan Samsung Galaxy A35 Rp 4.499.000.";
    for (const item of attach([text])) assert.deepEqual(item.priceSourceIndices, []);
    // The rival may also come from the comparison a product is added to
    const [added] = attach([text], [a55], ["Samsung Galaxy A35"]);
    assert.deepEqual(added.priceSourceIndices, []);
  });

  it("accepts rounded wording but not a structured price that differs from the shown one", () => {
    assert.deepEqual(attach(["Samsung Galaxy A55 sekitar 6 jutaan."])[0].priceSourceIndices, [0]);
    const mismatch = { ...a55, tagPrice: "Rp 2.999.000" };
    assert.deepEqual(
      attach(["Samsung Galaxy A55 dijual Rp 5.999.000."], [mismatch])[0].priceSourceIndices,
      []
    );
  });

  it("marks everything unproven without search results", () => {
    const [item] = attach([]);
    assert.deepEqual(item.priceSourceIndices, []);
    assert.equal(item.citation?.verified, false);
  });
});

describe("claims for pasted text", () => {
  const pasted = "Tumbler Beta 600 ml, stainless 304, tahan dingin 24 jam, garansi 1 tahun.";
  const claimAfter = (claim: string, verified = false) =>
    dropInventedClaims(
      [makeItem({ claim, citation: { sourceIndices: verified ? [0] : [], verified } })],
      pasted
    )[0].claim;

  it("drops a quote that is not in the text", () => {
    assert.equal(
      claimAfter('Klaim: "Dinding ganda kedap udara untuk penyimpanan harian"'),
      CLAIM_NOT_FOUND
    );
  });

  it("keeps quotes from the text, and leaves researched products alone", () => {
    const real = 'Klaim: "Tahan dingin 24 jam"';
    assert.equal(claimAfter(real), real);
    const researched = 'Klaim: "Dinding ganda kedap udara"';
    assert.equal(claimAfter(researched, true), researched);
  });
});

describe("reality evidence", () => {
  it("tells shops and brand sites from independent ones", () => {
    assert.equal(isSellerSource(sources[0], a55.name), true);
    assert.equal(isSellerSource(sources[1], a55.name), false);
    assert.equal(isSellerSource(sources[2], a55.name), true);
    const magazine = { title: "applemagazine.com", url: "https://x.example", domain: "applemagazine.com" };
    assert.equal(isSellerSource(magazine, "Apple iPhone 17"), false);
  });

  it("keeps only independent sources that mention the product", () => {
    const [item] = attach([
      "Samsung Galaxy A55 dijual Rp 5.999.000.",
      "Samsung Galaxy A55 kameranya noise di malam hari.",
    ]);
    // [1] is a shop, [3] never mentioned it, [9] does not exist
    assert.deepEqual(pickRealitySources(item, [1, 2, 2, 3, 9, "2"], sources), [1]);
    assert.deepEqual(pickRealitySources(item, undefined, sources), []);
  });
});
