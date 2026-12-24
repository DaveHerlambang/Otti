import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  checkBudget,
  finalizeRecommendation,
  parseBudget,
  recommendFromScores,
} from "./budget.ts";
import { extractRupiahAmounts, formatIdr } from "./rupiah.ts";
import { PersonalRecommendationSchema } from "./schema.ts";
import { makeItem } from "./test-item.ts";

const phone = (id: string, price: number, balanced = 80) =>
  makeItem({
    id,
    name: id,
    tagPrice: formatIdr(price),
    costData: { tagPriceIdr: price },
    scores: { balanced, hemat: 70, nyaman: 80, awet: 80 },
  });
const recommend = (id: string | null) => ({
  prioritySummary: "Kamera",
  recommendedItemId: id,
  headline: `AI bilang ${id}`,
  reasoning: ["Alasan AI"],
  tradeoffNote: "Catatan AI",
  budgetVerdict: "Semua masuk budget kok",
  itemScores: {},
  itemBudgetFit: { mahal: "within" as const },
});

describe("Rupiah amounts", () => {
  it("formats with dot separators", () => {
    assert.equal(formatIdr(3166.7), "Rp 3.167");
    assert.equal(formatIdr(2_250_000), "Rp 2.250.000");
  });

  it("reads the ways people write a budget", () => {
    const cases: Array<[string, number | null]> = [
      ["200rb", 200_000],
      ["Rp 200 ribu", 200_000],
      ["150k", 150_000],
      ["1,5 jt", 1_500_000],
      ["1.5 juta", 1_500_000],
      ["Rp 1.500.000", 1_500_000],
      ["Rp1.500.000,-", 1_500_000],
      ["1.500.000,00", 1_500_000],
      ["1500000", 1_500_000],
      ["maks 2 jutaan", 2_000_000],
      ["1-2 jt", 2_000_000],
      ["500rb sampai 1 juta", 1_000_000],
      ["RAM 16GB, budget 10jt", 10_000_000],
      ["2 laptop 12 jt", 12_000_000],
      ["murah aja", null],
      ["100", null],
      ["$200", null],
      ["", null],
    ];
    for (const [text, expected] of cases) {
      assert.equal(parseBudget(text), expected, text);
    }
  });

  it("does not mistake specs and counts for prices", () => {
    for (const text of ["baterai 50000 mAh", "Galaxy A55", "RTX 5060 Ti", "TV 4K", "i9-12900K", "10rb terjual", "12.000 ulasan"]) {
      assert.deepEqual(extractRupiahAmounts(text), [], text);
    }
  });
});

describe("budget status", () => {
  it("marks Rp1,9 juta as over a Rp1 juta budget, whatever the AI says", () => {
    const items = [phone("mahal", 1_900_000, 95), phone("murah", 850_000, 70)];
    const rec = finalizeRecommendation(recommend("mahal"), items, "Rp 1.000.000");
    assert.equal(rec.itemBudgetFit?.mahal, "over");
    assert.equal(rec.itemOverBudgetIdr?.mahal, 900_000);
    assert.match(rec.budgetVerdict ?? "", /1 dari 2 .*mahal lebih Rp 900\.000/);
    // The pick and every sentence written for it are replaced together
    assert.equal(rec.recommendedItemId, "murah");
    assert.ok(!JSON.stringify(rec).includes("AI"));
    PersonalRecommendationSchema.parse(rec);
  });

  it("recommends nothing when everything is over budget", () => {
    const items = [phone("a", 3_000_000), phone("b", 4_000_000)];
    const rec = finalizeRecommendation(recommend("a"), items, "2 jt");
    assert.equal(rec.recommendedItemId, null);
    assert.match(rec.headline, /Skip dulu/);
  });

  it("keeps the AI's pick and text when it fits", () => {
    const items = [phone("a", 1_000_000), phone("b", 1_950_000)];
    const rec = finalizeRecommendation(recommend("a"), items, "2 jt");
    assert.equal(rec.headline, "AI bilang a");
    assert.deepEqual(rec.itemBudgetFit, { a: "within", b: "tight" });
  });

  it("says so when the budget or a price is unreadable", () => {
    const items = [phone("a", 1_000_000), makeItem({ id: "b", name: "b", tagPrice: "Cek harga" })];
    assert.deepEqual(checkBudget(items, "2 jt").fit, { a: "within", b: "unknown" });
    assert.match(checkBudget(items, "2 jt").verdict, /Harga b belum pasti/);
    const vague = checkBudget(items, "secukupnya");
    assert.equal(vague.budgetIdr, null);
    assert.deepEqual(vague.fit, { a: "unknown", b: "unknown" });
  });

  it("uses the monthly total for rent", () => {
    const kos = makeItem({
      id: "kos",
      costData: { tagPriceIdr: 1_850_000, monthlyExtraIdr: 480_000, unit: "bulan" },
    });
    assert.equal(checkBudget([kos], "2 juta", "kos").overIdr.kos, 330_000);
    assert.equal(checkBudget([kos], "30 juta per tahun", "kos").fit.kos, "tight");
    const yearly = makeItem({ id: "y", costData: { tagPriceIdr: 18_000_000, unit: "tahun" } });
    assert.equal(checkBudget([yearly], "2 juta", "kos").fit.y, "within");
  });

  it("drops budget claims when the user gave no budget", () => {
    const rec = finalizeRecommendation(recommend("mahal"), [phone("mahal", 5_000_000)]);
    assert.equal(rec.budgetVerdict, undefined);
    assert.equal(rec.itemBudgetFit, undefined);
  });

  it("explains a score-only recommendation without demo text", () => {
    const rec = recommendFromScores([phone("a", 1, 70), phone("b", 1, 90)], "kamera");
    assert.equal(rec.recommendedItemId, "b");
    assert.ok(!/demo|pratinjau|API_KEY/i.test(JSON.stringify(rec)));
    PersonalRecommendationSchema.parse(rec);
  });
});
