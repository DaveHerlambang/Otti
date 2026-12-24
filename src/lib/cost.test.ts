import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyCostMetrics,
  computeItemCostBreakdown,
  countRefills,
  ensureUniqueIds,
} from "./cost.ts";
import { ComparisonDatasetSchema, type CategoryKey, type CostBreakdown } from "./schema.ts";
import { checkBudget } from "./budget.ts";
import { PRESET_DATASETS } from "./presets.ts";
import { formatIdr } from "./rupiah.ts";
import { makeDataset, makeItem } from "./test-item.ts";

function compare(category: CategoryKey, ...costs: CostBreakdown[]) {
  const result = applyCostMetrics(
    makeDataset(
      costs.map((costData, idx) => makeItem({
          id: `p${idx}`,
          name: `P${idx}`,
          tagPrice: formatIdr(costData.tagPriceIdr ?? 0),
          costData,
        })
      ),
      { category }
    )
  );
  return {
    basis: result.costComparison,
    hemat: result.items.map((it) => it.scores.hemat),
    x: result.items.map((it) => it.coords.x),
    cost: result.items.map((it) => it.costData?.effectiveCostIdr),
    label: result.items.map((it) => it.realPrice),
    note: result.items.map((it) => it.costData?.costNote ?? ""),
  };
}

describe("price text against price number", () => {
  const rent = (tagPrice: string, costData?: CostBreakdown) => {
    const once = applyCostMetrics(
      makeDataset([makeItem({ tagPrice, costData })], { category: "kos" })
    );
    // Adding a product or retrying the audit runs the same maths again
    assert.deepEqual(applyCostMetrics(once), once);
    return once.items[0];
  };

  it("ignores an extra zero in the number behind a monthly rent", () => {
    const slip = { tagPriceIdr: 18_000_000, netQty: 1, unit: "tahun", monthlyExtraIdr: 200_000 };
    assert.equal(rent("Rp 1.800.000/bulan", slip).costData?.effectiveCostIdr, 24_000_000);
    assert.equal(rent("Rp 1,8 jt per bln", slip).costData?.effectiveCostIdr, 24_000_000);
    assert.equal(rent("Rp 18.000.000/tahun", slip).costData?.effectiveCostIdr, 20_400_000);
  });

  it("computes nothing when the clash cannot be settled", () => {
    const item = rent("Rp 1.800.000", { tagPriceIdr: 18_000_000, netQty: 1, unit: "tahun" });
    assert.equal(item.costData?.effectiveCostIdr, undefined);
    assert.equal(item.realPrice, "Belum bisa dihitung");
    assert.equal(checkBudget([item], "2 jt", "kos").fit[item.id], "unknown");
  });

  it("accepts a total that matches the shown price per period or piece", () => {
    const months = rent("Rp 1.800.000", { tagPriceIdr: 18_000_000, netQty: 10, unit: "bulan" });
    assert.equal(months.costData?.effectiveCostIdr, 21_600_000);
    const [mask] = applyCostMetrics(
      makeDataset(
        [
          makeItem({
            tagPrice: "Rp 25.000/lembar",
            costData: { tagPriceIdr: 250_000, netQty: 10, unit: "lembar" },
          }),
        ],
        { category: "skincare" }
      )
    ).items;
    assert.equal(mask.costData?.effectiveCostIdr, 25_000);
  });

  it("uses the shown price for goods, and leaves small differences alone", () => {
    const [clash, close] = applyCostMetrics(
      makeDataset(
        [
          makeItem({ id: "a", tagPrice: "Rp 7.500.000", costData: { tagPriceIdr: 75_000_000 } }),
          makeItem({ id: "b", tagPrice: "Rp 7,5 - 8 juta", costData: { tagPriceIdr: 7_500_000 } }),
        ],
        { category: "gadget" }
      )
    ).items;
    assert.equal(clash.costData?.effectiveCostIdr, 7_500_000);
    assert.equal(close.costData?.effectiveCostIdr, 7_500_000);
  });
});

describe("12-month cost", () => {
  it("counts the shaver itself, not only its refill", () => {
    const r = compare(
      "daily_gear",
      { tagPriceIdr: 899_000, refillPriceIdr: 90_000, usageMonths: 6, netQty: 1, unit: "pcs" },
      { tagPriceIdr: 350_000, netQty: 1, unit: "pcs" }
    );
    assert.equal(r.basis, "annual");
    assert.deepEqual(r.cost, [989_000, 350_000]);
    assert.ok(r.hemat[1] > r.hemat[0]);
    assert.match(r.note[0], /1× refill Rp 90\.000 tiap 6 bln/);
  });

  it("does not let a cheap refill hide the price of a cream", () => {
    const refillable = { tagPriceIdr: 185_000, refillPriceIdr: 110_000, netQty: 15, unit: "g" };
    const plain = { tagPriceIdr: 125_000, netQty: 15, unit: "g" };
    const perGram = compare("skincare", refillable, plain);
    assert.equal(perGram.basis, "unit");
    assert.ok(perGram.hemat[1] > perGram.hemat[0]);

    // Over a year the refills do pay off, and then the ranking may flip
    const yearly = compare(
      "skincare",
      { ...refillable, usageMonths: 2 },
      { ...plain, usageMonths: 2 }
    );
    assert.deepEqual(yearly.cost, [185_000 + 5 * 110_000, 6 * 125_000]);
    assert.ok(yearly.hemat[0] > yearly.hemat[1]);
  });

  it("converts yearly and monthly rent to the same period", () => {
    const r = compare(
      "kos",
      { tagPriceIdr: 18_000_000, unit: "tahun" },
      { tagPriceIdr: 1_800_000, unit: "bulan" }
    );
    assert.deepEqual(r.cost, [18_000_000, 21_600_000]);
    assert.ok(r.hemat[0] > r.hemat[1]);
    assert.match(r.note[0], /Rp 1\.500\.000\/bln/);
  });

  it("adds rent extras and one-time fees, and ignores the room size", () => {
    const r = compare(
      "kos",
      { tagPriceIdr: 1_800_000, monthlyExtraIdr: 450_000, unit: "bulan" },
      { tagPriceIdr: 2_000_000, oneTimeFeeIdr: 500_000, netQty: 12, unit: "m2" }
    );
    assert.deepEqual(r.cost, [27_000_000, 24_500_000]);
  });

  it("refuses to rank products sold in different units", () => {
    const r = compare(
      "skincare",
      { tagPriceIdr: 20_000, netQty: 1, unit: "pcs" },
      { tagPriceIdr: 90_000, netQty: 100, unit: "g" }
    );
    assert.equal(r.basis, "none");
    assert.equal(r.hemat[0], r.hemat[1]);
    assert.equal(r.x[0], r.x[1]);

    const known = compare(
      "skincare",
      { tagPriceIdr: 20_000, netQty: 1, unit: "pcs", usageMonths: 0.25 },
      { tagPriceIdr: 90_000, netQty: 100, unit: "g", usageMonths: 4 }
    );
    assert.equal(known.basis, "annual");
    assert.deepEqual(known.cost, [48 * 20_000, 3 * 90_000]);
  });

  it("ranks tiny unit prices before rounding and shows them per liter", () => {
    const r = compare(
      "fnb",
      { tagPriceIdr: 6_000, netQty: 19, unit: "liter" },
      { tagPriceIdr: 7_000, netQty: 19, unit: "liter" }
    );
    assert.equal(r.basis, "unit");
    assert.equal(r.label[0], "Rp 316/liter");
    assert.ok(r.hemat[0] > r.hemat[1]);
  });

  it("counts refills for every interval", () => {
    assert.deepEqual([5, 7, 8, 11, 12, 24].map((m) => countRefills(m)), [2, 1, 1, 1, 0, 0]);
    assert.equal(countRefills(0.1), 119);
  });

  it("uses the size of the refill when it differs from the first pack", () => {
    const cost = computeItemCostBreakdown(
      { tagPriceIdr: 100_000, netQty: 100, unit: "ml", usageMonths: 2, refillPriceIdr: 150_000, refillQty: 250 },
      "skincare"
    );
    // 10 months left, one refill lasts 5 months
    assert.equal(cost?.effectiveCostIdr, 100_000 + 2 * 150_000);
  });

  it("keeps two variants with the same id apart", () => {
    const { items } = applyCostMetrics(
      makeDataset(
        [
          makeItem({ id: "hp", name: "HP 128GB", costData: { tagPriceIdr: 3_000_000 } }),
          makeItem({ id: "hp", name: "HP 256GB", costData: { tagPriceIdr: 6_000_000 } }),
        ],
        { category: "gadget" }
      )
    );
    assert.notEqual(items[0].id, items[1].id);
    assert.ok(items[0].scores.hemat > items[1].scores.hemat);
    const ids = ensureUniqueIds(["a", "a-2", "a"].map((id) => makeItem({ id }))).map((it) => it.id);
    assert.equal(new Set(ids).size, 3);
  });

  it("never treats a laptop's weight as something you use up", () => {
    const r = compare(
      "gadget",
      { tagPriceIdr: 12_000_000, netQty: 1.2, unit: "kg" },
      { tagPriceIdr: 9_000_000, netQty: 1.6, unit: "kg" }
    );
    assert.equal(r.basis, "annual");
    assert.deepEqual(r.cost, [12_000_000, 9_000_000]);
  });

  it("reads the shown price when the structured one is missing, but never a range", () => {
    const { items, costComparison } = applyCostMetrics(
      makeDataset(
        [
          makeItem({ id: "a", tagPrice: "Rp 5.999.000 (8/256GB)" }),
          makeItem({ id: "b", tagPrice: "Rp 4 jt - 5 jt" }),
        ],
        { category: "gadget" }
      )
    );
    assert.equal(items[0].costData?.effectiveCostIdr, 5_999_000);
    assert.equal(items[1].realPrice, "Belum bisa dihitung");
    assert.equal(costComparison, "none");
  });

  it("keeps hemat and the map position in the same order", () => {
    const r = compare(
      "gadget",
      { tagPriceIdr: 5_000_000 },
      { tagPriceIdr: 2_000_000 },
      { tagPriceIdr: 3_000_000 }
    );
    assert.ok(r.hemat[1] > r.hemat[2] && r.hemat[2] > r.hemat[0]);
    assert.ok(r.x[1] > r.x[2] && r.x[2] > r.x[0]);
  });

  it("gives the same result when it runs twice, and produces valid datasets", () => {
    for (const preset of Object.values(PRESET_DATASETS)) {
      const once = applyCostMetrics(preset);
      assert.notEqual(once.costComparison, "none", preset.tag);
      assert.deepEqual(applyCostMetrics(once), once);
      ComparisonDatasetSchema.parse(once);
    }
  });
});

it("names a deposit that a per-unit price leaves out, and short periods in days", () => {
  const unitOnly = computeItemCostBreakdown(
    { tagPriceIdr: 25_000, netQty: 19, unit: "liter", oneTimeFeeIdr: 52_000 },
    "fnb"
  );
  assert.equal(unitOnly?.costBasis, "unit");
  assert.match(unitOnly?.costNote ?? "", /belum termasuk biaya awal Rp\s?52\.000/);
  const mask = computeItemCostBreakdown(
    { tagPriceIdr: 29_000, netQty: 1, unit: "lembar", usageMonths: 0.25 },
    "skincare"
  );
  assert.match(mask?.costNote ?? "", /habis 8 hari/);
});
