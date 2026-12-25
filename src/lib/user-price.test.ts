import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { finalizeRecommendation } from "./budget.ts";
import { cleanPriceDate, describeStalePrice } from "./checked-at.ts";
import { ComparisonDatasetSchema } from "./schema.ts";
import { applyMetrics, rankItems } from "./scoring.ts";
import { makeDataset, makeItem } from "./test-item.ts";
import { applyUserPrices, parseAmount, repriceRecommendation, type PriceEdit } from "./user-price.ts";

const edit = (price: number, extra: Partial<PriceEdit> = {}): PriceEdit => ({
  price,
  shipping: 0,
  fee: 0,
  voucher: 0,
  ...extra,
});
const phones = applyMetrics(
  makeDataset(
    [
      makeItem({ id: "a", name: "HP A1", costData: { tagPriceIdr: 5_000_000 }, checks: {}, priceSourceIndices: [0] }),
      makeItem({ id: "b", name: "HP B2", costData: { tagPriceIdr: 3_000_000 }, checks: {} }),
    ],
    { category: "gadget", headline: "HP B2 menang karena murah" }
  )
);

describe("user prices", () => {
  it("reads one clear amount", () => {
    const cases: Array<[string, number | null]> = [
      ["150000", 150_000], ["150.000", 150_000], ["Rp 1,5 jt", 1_500_000], ["9rb", 9_000],
      ["9000", 9_000], ["0", 0], ["", null], ["murah", null], ["1-2 jt dan 3 jt", null],
      ["99999999999999", null],
    ];
    for (const [text, expected] of cases) assert.equal(parseAmount(text), expected, text);
  });

  it("changes ranking, map and headline, and leaves the original alone", () => {
    const before = structuredClone(phones);
    assert.equal(rankItems(phones.items).ranked[0].id, "b");
    const next = applyUserPrices(phones, {
      a: edit(1_600_000, { shipping: 20_000, fee: 5_000, voucher: 125_000 }),
    });
    assert.equal(next.items[0].tagPrice, "Rp 1.500.000");
    assert.equal(next.items[0].costData?.effectiveCostIdr, 1_500_000);
    assert.equal(next.items[0].priceFromUser, true);
    assert.deepEqual(next.items[0].priceSourceIndices, []);
    assert.ok(next.items[0].coords.x > next.items[1].coords.x);
    assert.equal(rankItems(next.items).ranked[0].id, "a");
    assert.match(next.headline, /^HP A1 unggul/);
    assert.deepEqual(phones, before);
    assert.equal(applyUserPrices(phones, {}), phones);
    ComparisonDatasetSchema.parse(next);
  });

  it("takes rent per month, whatever period Otti found", () => {
    const kos = applyMetrics(
      makeDataset(
        [
          makeItem({ id: "a", tagPrice: "Rp 18.000.000/tahun", costData: { tagPriceIdr: 18_000_000, unit: "tahun", monthlyExtraIdr: 100_000 } }),
          makeItem({ id: "b", tagPrice: "Rp 1.800.000/bulan", costData: { tagPriceIdr: 1_800_000, unit: "bulan" } }),
        ],
        { category: "kos" }
      )
    );
    const next = applyUserPrices(kos, { a: edit(1_400_000) });
    assert.equal(next.items[0].tagPrice, "Rp 1.400.000/bulan");
    assert.equal(next.items[0].costData?.effectiveCostIdr, 18_000_000);
  });

  it("makes a product without a price comparable", () => {
    const unknown = applyMetrics(
      makeDataset(
        [
          makeItem({ id: "a", tagPrice: "Harga gak ketemu" }),
          makeItem({ id: "b", costData: { tagPriceIdr: 3_000_000 } }),
        ],
        { category: "gadget" }
      )
    );
    assert.equal(unknown.costComparison, "none");
    assert.equal(applyUserPrices(unknown, { a: edit(2_000_000) }).costComparison, "annual");
  });
});

describe("recommendation after a price change", () => {
  const rec = (budget: string, pick: string | null, itemScores = { a: 70, b: 90 }) =>
    finalizeRecommendation(
      {
        prioritySummary: "Kamera",
        recommendedItemId: pick,
        headline: "Ambil HP B2",
        reasoning: ["Alasan"],
        tradeoffNote: "Catatan",
        itemScores,
      },
      phones.items,
      budget,
      "gadget"
    );

  it("drops a pick that no longer fits the budget", () => {
    const next = applyUserPrices(phones, { a: edit(3_000_000), b: edit(4_000_000) });
    const result = repriceRecommendation(rec("3,5 jt", "b"), phones.items, next.items, "gadget");
    assert.equal(result.recommendedItemId, "a");
    assert.equal(result.itemBudgetFit?.b, "over");
  });

  it("shows the pick's real score and returns to the favourite once it fits", () => {
    const standIn = rec("4 jt", "a", { a: 95, b: 67 });
    assert.equal(standIn.recommendedItemId, "b");
    const cheaperB = applyUserPrices(phones, { b: edit(2_900_000) });
    const still = repriceRecommendation(standIn, phones.items, cheaperB.items, "gadget");
    assert.equal(still.recommendedItemId, "b");
    assert.deepEqual(still.itemScores, standIn.itemScores);
    assert.match(still.reasoning[0], new RegExp(`\\(${still.itemScores.b}\\)`));

    const cheaperA = applyUserPrices(phones, { a: edit(3_900_000) });
    const back = repriceRecommendation(standIn, phones.items, cheaperA.items, "gadget");
    assert.equal(back.recommendedItemId, "a");
    assert.match(back.headline, /masuk budget/);

    const bothOver = applyUserPrices(phones, { b: edit(4_500_000) });
    const none = repriceRecommendation(standIn, phones.items, bothOver.items, "gadget");
    assert.equal(none.recommendedItemId, null);
    assert.match(none.reasoning[0], /^HP A1 paling cocok/);
  });

  it("finds a pick once something fits", () => {
    const none = rec("2 jt", "b");
    assert.equal(none.recommendedItemId, null);
    const next = applyUserPrices(phones, { a: edit(1_900_000) });
    const result = repriceRecommendation(none, phones.items, next.items, "gadget");
    assert.equal(result.recommendedItemId, "a");
    assert.match(result.headline, /masuk budget/);
  });
});

describe("price dates", () => {
  it("keeps real months only", () => {
    const now = new Date("2026-12-25T00:00:00Z");
    assert.equal(cleanPriceDate("2026-09", now), "2026-09");
    assert.equal(cleanPriceDate("2026-09-13", now), "2026-09");
    for (const bad of ["2027-01", "2026-13", "Sep 2026", "", null]) {
      assert.equal(cleanPriceDate(bad, now), undefined);
    }
  });

  it("flags a price from two or more months before the check", () => {
    const checkedAt = "2026-12-25T00:00:00.000Z";
    assert.equal(describeStalePrice("2026-09", checkedAt), "Sep 2026");
    assert.equal(describeStalePrice("2025-12", checkedAt), "Des 2025");
    assert.equal(describeStalePrice("2026-11", checkedAt), null);
    assert.equal(describeStalePrice(undefined, checkedAt), null);
  });
});
