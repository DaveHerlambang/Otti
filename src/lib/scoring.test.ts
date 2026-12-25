import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  alignHeadline,
  applyMetrics,
  BPOM_LISTED_MAX_SCORE,
  CHECKLISTS,
  parseChecks,
  rankItems,
} from "./scoring.ts";
import { PRESET_DATASETS } from "./presets.ts";
import { mergeAuditIntoDataset, sanitizeProductItem } from "./tco.ts";
import { makeDataset, makeItem } from "./test-item.ts";
import type { CategoryKey } from "./schema.ts";

const answers = (category: CategoryKey, answer: string) =>
  parseChecks(Object.fromEntries(CHECKLISTS[category].map((def) => [def.key, answer])));

const named = (name: string, balanced: number) =>
  makeItem({ id: name, name, scores: { balanced, hemat: 50, nyaman: 50, awet: 50 } });

describe("checklist scores", () => {
  it("reads answers, and trusts nothing it cannot read", () => {
    assert.deepEqual(
      parseChecks({
        a: "ya: garansi resmi 1 tahun",
        b: "Sebagian - cuma layar",
        c: "tidak: banyak yang ngeluh",
        d: "tidak tahu",
        e: "Tidak tahu: gak ada datanya",
        f: "ya",
        g: "yakin bagus banget",
        h: 5,
      }),
      {
        a: { answer: "yes", reason: "garansi resmi 1 tahun" },
        b: { answer: "partly", reason: "cuma layar" },
        c: { answer: "no", reason: "banyak yang ngeluh" },
        d: { answer: "unknown" },
        e: { answer: "unknown" },
        f: { answer: "unknown" },
        g: { answer: "unknown" },
      }
    );
    assert.deepEqual(parseChecks(null), {});
  });

  it("gives a full yes about real use only to reviews and tests", () => {
    assert.deepEqual(
      parseChecks({
        performa: "ya: lancar di Genshin 60 fps [review]",
        layar_kontrol: "ya: AMOLED 120Hz [spek].",
        daya: "ya: baterai 5000 mAh",
        garansi_resmi: "ya: 1 tahun dari SEIN [spek]",
        minim_keluhan: "tidak: engsel patah setelah 5 bulan (review)",
        servis: "ya: [spek]",
      }),
      {
        performa: { answer: "yes", reason: "lancar di Genshin 60 fps" },
        layar_kontrol: { answer: "partly", reason: "AMOLED 120Hz", lowered: "spec" },
        daya: { answer: "partly", reason: "baterai 5000 mAh", lowered: "spec" },
        garansi_resmi: { answer: "yes", reason: "1 tahun dari SEIN" },
        minim_keluhan: { answer: "no", reason: "engsel patah setelah 5 bulan" },
        servis: { answer: "unknown" },
      }
    );
  });

  it("lowers a yes whose reason lacks the fact that was asked for", () => {
    const { bahan_jelas, minim_keluhan, servis, garansi_resmi } = parseChecks({
      bahan_jelas: "ya: mengandung 5 jenis ceramide dan centella [spek]",
      minim_keluhan: "ya: mayoritas pengguna lancar tanpa masalah besar [review]",
      servis: "ya: service center tersebar luas [spek]",
      garansi_resmi: "ya: dijamin distributor lokal [spek]",
    });
    for (const check of [bahan_jelas, minim_keluhan, servis, garansi_resmi]) {
      assert.equal(check.answer, "partly");
      assert.equal(check.lowered, "vague");
    }
    const good = parseChecks({
      bahan_jelas: "ya: niacinamide 5% [spek]",
      minim_keluhan: "ya: tidak ada isu setelah 6 bulan [review]",
      servis: "ya: update OS sampai 2031 [spek]",
    });
    assert.ok(Object.values(good).every((check) => check.answer === "yes"));
  });

  it("asks unique questions that cover both sides of the score", () => {
    for (const definitions of Object.values(CHECKLISTS)) {
      assert.ok(definitions.length >= 4 && definitions.length <= 6);
      assert.equal(new Set(definitions.map((def) => def.key)).size, definitions.length);
      assert.equal(new Set(definitions.map((def) => def.dimension)).size, 2);
    }
  });

  it("computes scores and map height from the answers, not from the AI's own numbers", () => {
    const item = (id: string, answer: string, balanced: number) =>
      makeItem({
        id,
        costData: { tagPriceIdr: 1_000_000 },
        scores: { balanced, hemat: 99, nyaman: 99, awet: 99 },
        checks: answers("gadget", answer),
      });
    const { items } = applyMetrics(
      makeDataset([item("bagus", "ya: ada [review]", 10), item("jelek", "tidak: rusak", 99)], {
        category: "gadget",
      })
    );
    assert.equal(items[0].scores.nyaman, 95);
    assert.equal(items[1].scores.awet, 25);
    assert.ok(items[0].scores.balanced > items[1].scores.balanced + 30);
    assert.ok(items[0].coords.y < items[1].coords.y);
    assert.equal(items[0].scores.hemat, items[1].scores.hemat);
  });

  it("fills in questions the AI skipped as unknown", () => {
    const { items } = applyMetrics(
      makeDataset(
        [
          sanitizeProductItem({ name: "A", checks: { performa: "ya: kencang" } }, 0, "#DCE7F5"),
          sanitizeProductItem({ name: "B" }, 1, "#DCE7F5"),
        ],
        { category: "gadget" }
      )
    );
    assert.equal(Object.keys(items[1].checks!).length, CHECKLISTS.gadget.length);
    assert.equal(items[1].scores.nyaman, 50);
    assert.ok(items[0].scores.nyaman > 50);
  });

  it("keeps the hand-written scores of presets", () => {
    for (const preset of Object.values(PRESET_DATASETS)) {
      const before = preset.items.map((it) => it.scores.balanced);
      assert.deepEqual(applyMetrics(preset).items.map((it) => it.scores.balanced), before);
    }
  });

  it("never lets a product on BPOM's list win", () => {
    const { items } = applyMetrics(
      makeDataset(
        [
          makeItem({ id: "x", name: "Tabita Daily Cream", costData: { tagPriceIdr: 50_000 }, checks: answers("skincare", "ya: ada [review]") }),
          makeItem({ id: "y", name: "Pelembap Biasa", costData: { tagPriceIdr: 150_000 }, checks: answers("skincare", "tidak: ada") }),
        ],
        { category: "skincare" }
      )
    );
    assert.ok(Object.values(items[0].scores).every((score) => score <= BPOM_LISTED_MAX_SCORE));
    assert.equal(rankItems(items).ranked[0].id, "y");
  });
});

describe("ranking and headline", () => {
  it("calls differences under 5 points too close", () => {
    assert.deepEqual(rankItems([named("A1", 70), named("B2", 74)]).tied.map((it) => it.id), ["B2", "A1"]);
    assert.deepEqual(rankItems([named("A1", 70), named("B2", 75)]).tied, []);
    assert.equal(rankItems([named("A1", 71), named("B2", 74), named("C3", 60)]).tied.length, 2);
  });

  it("keeps a headline that agrees with the ranking", () => {
    const items = [named("Samsung Galaxy A35", 60), named("Samsung Galaxy A55", 80)];
    for (const text of ["A55 menang karena kameranya", "Mending yang layarnya lebih terang"]) {
      assert.equal(alignHeadline(text, items), text);
    }
  });

  it("replaces a headline that crowns another product", () => {
    const items = [named("Samsung Galaxy A35", 60), named("Samsung Galaxy A55", 80)];
    assert.match(alignHeadline("A35 menang telak", items), /^Samsung Galaxy A55 unggul/);
    const iphones = [named("iPhone 17 256GB", 60), named("iPhone 17 Pro 256GB", 80)];
    assert.match(alignHeadline("iPhone 17 paling waras", iphones), /^iPhone 17 Pro 256GB unggul/);
    assert.equal(alignHeadline("iPhone 17 Pro menang", iphones), "iPhone 17 Pro menang");
    const kos = [named("Kos Melati Tebet", 80), named("Kos Kenanga Pancoran", 60)];
    assert.match(alignHeadline("Kenanga lebih santai bayarnya", kos), /^Kos Melati Tebet unggul/);
  });

  it("does not crown anyone in a tie", () => {
    const items = [named("Samsung Galaxy A35", 78), named("Samsung Galaxy A55", 80)];
    assert.match(alignHeadline("A55 menang tipis", items), /^Beda tipis: Samsung Galaxy A55 dan/);
    const close = "Beda tipis, A35 lebih murah tapi A55 lebih awet";
    assert.equal(alignHeadline(close, items), close);
  });

  it("replaces a headline that calls the costlier product cheap", () => {
    const priced = (name: string, hemat: number) =>
      makeItem({ id: name, name, scores: { balanced: 80, hemat, nyaman: 80, awet: 80 } });
    const items = [priced("Mediheal Teatree Mask", 84), priced("Skintific Mugwort Clay", 71)];
    const wrong = "Beda tipis: Mediheal menang praktis, Skintific lebih oke buat hemat";
    assert.match(alignHeadline(wrong, items), /^Beda tipis: Mediheal Teatree Mask dan/);
    for (const right of [
      "Beda tipis: Mediheal lebih hemat, Skintific lebih lengkap",
      "Beda tipis, Skintific gak semurah Mediheal",
    ]) {
      assert.equal(alignHeadline(right, items), right);
    }
  });

  it("applies to the audit's headline as well", () => {
    const patch = (id: string) => ({ id, vibeLine: "v", claim: "c", reality: "r" });
    const audited = mergeAuditIntoDataset(makeDataset([named("A35", 60), named("A55", 80)]), {
      headline: "A35 juaranya",
      itemAudits: [patch("A35"), patch("A55")],
    });
    assert.match(audited.headline, /^A55 unggul/);
  });
});
