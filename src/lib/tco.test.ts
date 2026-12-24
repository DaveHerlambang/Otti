import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ComparisonDatasetSchema,
  CostBreakdownSchema,
  ProductItemSchema,
} from "./schema.ts";
import {
  mergeAuditIntoDataset,
  mergeContenderIntoDataset,
  PENDING_AUDIT_TEXT,
  sanitizeCostData,
  sanitizeProductItem,
  settleAudit,
  UNAUDITED_TEXT,
} from "./tco.ts";
import { hashImageBase64 } from "./image-hash.ts";
import { fitScreenshotSize } from "./screenshot-size.ts";
import { isOpenReadableUrl } from "./link-resolver.ts";
import { PRESET_CARDS } from "./presets.ts";
import { getAdaptiveSwatch } from "./swatch.ts";
import { makeItem } from "./test-item.ts";

describe("dataset merging & sanitizing", () => {
  it("parses legacy v0.3.x Firestore cached datasets without breaking", () => {
    const legacyV03 = {
      tag: "Beauty · Cushion harian",
      headline: "Cushion A vs B",
      rowLabels: [
        { key: "finish", label: "Finish" },
        { key: "awet", label: "Awet" },
      ],
      items: [
        makeItem({ id: "legacy-1", name: "Cushion A" }),
        makeItem({ id: "legacy-2", name: "Cushion B" }),
      ],
    };

    const parsed = ComparisonDatasetSchema.parse(legacyV03);
    assert.equal(parsed.items.length, 2);
    assert.equal(parsed.sleeperPick, undefined);
    assert.equal(parsed.variantWarning, undefined);
  });

  it("merges a new contender while preserving existing citation indices and recalibrating TCO", () => {
    const baseDataset = ComparisonDatasetSchema.parse({
      tag: "Tech · Wireless Headphone",
      category: "gadget",
      headline: "AirPods Max vs Beats Studio Pro",
      rowLabels: [
        { key: "anc", label: "ANC" },
        { key: "baterai", label: "Baterai" },
      ],
      sources: [
        { title: "Apple ID", url: "https://apple.com/id/max", domain: "apple.com" },
        { title: "Beats ID", url: "https://beats.com/studio", domain: "beats.com" },
      ],
      items: [
        makeItem({
          id: "airpods-max",
          name: "Apple AirPods Max",
          costData: { tagPriceIdr: 8999000 },
          citation: { sourceIndices: [0], verified: true },
        }),
        makeItem({
          id: "beats-studio",
          name: "Beats Studio Pro",
          costData: { tagPriceIdr: 4499000 },
          citation: { sourceIndices: [1], verified: true },
        }),
      ],
    });

    const sony = makeItem({
      id: "sony-xm5",
      name: "Sony WH-1000XM5",
      tagPrice: "Rp 4.500.000",
      costData: { tagPriceIdr: 4500000 },
    });

    const merged = mergeContenderIntoDataset({
      dataset: baseDataset,
      newItem: sony,
      newSources: [
        { title: "Sony ID", url: "https://sony.co.id/xm5", domain: "sony.co.id" },
      ],
      newSupports: [
        { text: "Sony WH-1000XM5 dibanderol sekitar Rp 4.500.000 di Indonesia.", chunkIndices: [0] },
      ],
      rawChunkIndexToNewSourceIndex: new Map([[0, 0]]),
      swatch: "#F3E4B8",
      checkedAt: "2026-12-24T00:00:00.000Z",
    });

    assert.equal(merged.addedItemId, "sony-xm5");
    assert.equal(merged.dataset.items.length, 3);
    assert.equal(merged.dataset.sources?.length, 3);
    // Existing items keep their original citation indices untouched
    assert.deepEqual(merged.dataset.items[0].citation?.sourceIndices, [0]);
    assert.deepEqual(merged.dataset.items[1].citation?.sourceIndices, [1]);
    // New item points to merged source index 2
    assert.deepEqual(merged.dataset.items[2].citation?.sourceIndices, [2]);
    assert.deepEqual(merged.dataset.items[2].priceSourceIndices, [2]);
    // Nothing ties its claim to a source, and that has to be visible
    assert.deepEqual(merged.dataset.items[2].realitySourceIndices, []);
    assert.equal(merged.dataset.items[2].evidence, undefined);
    // Monotonic hemat across all 3 items (4.499M >= 4.5M > 8.999M)
    assert.ok(merged.dataset.items[1].scores.hemat >= merged.dataset.items[2].scores.hemat);
    assert.ok(merged.dataset.items[2].scores.hemat > merged.dataset.items[0].scores.hemat);
  });

  it("distinguishes open readable URLs from gated marketplace links", () => {
    assert.equal(isOpenReadableUrl("https://www.apple.com/id/macbook-air/"), true);
    assert.equal(isOpenReadableUrl("https://www.blibli.com/p/sony-wh-1000xm5/ps--123"), true);
    assert.equal(isOpenReadableUrl("https://id.shp.ee/abc123"), false);
    assert.equal(isOpenReadableUrl("https://shopee.co.id/product/123/456"), false);
    assert.equal(isOpenReadableUrl("https://vt.tiktok.com/xyz"), false);
  });

  it("merges Pass 2 audit while keeping deterministic hemat, coords.x, and citations locked", () => {
    const pass1 = ComparisonDatasetSchema.parse({
      tag: "Tech · Laptop",
      category: "gadget",
      headline: "Otti lagi bedah klaim...",
      rowLabels: [
        { key: "ram", label: "RAM" },
        { key: "bat", label: "Baterai" },
      ],
      sources: [{ title: "Apple ID", url: "https://apple.com/id", domain: "apple.com" }],
      items: [
        makeItem({
          id: "mac-m2",
          name: "MacBook Air M2",
          scores: { balanced: 80, hemat: 91, nyaman: 82, awet: 84 },
          coords: { x: 82, y: 40 },
          citation: { sourceIndices: [0], verified: true },
        }),
        makeItem({
          id: "zen-14",
          name: "ASUS Zenbook 14",
          scores: { balanced: 79, hemat: 62, nyaman: 80, awet: 78 },
          coords: { x: 40, y: 45 },
          citation: { sourceIndices: [], verified: false },
        }),
      ],
    });

    const audited = mergeAuditIntoDataset(pass1, {
      headline: "MacBook Air M2 lebih murah, tapi RAM 8GB bikin sesak.",
      clarifierQuestions: ["Sering buka banyak tab?", "Butuh layar OLED?"],
      sleeperPick: null,
      itemAudits: [
        {
          id: "mac-m2",
          vibeLine: "Baterai badak, tapi RAM 8GB udah mepet banget.",
          claim: 'Klaim: "8GB di Mac setara 16GB"',
          reality: "Buka Chrome + Figma langsung swap ke SSD.",
          scores: { balanced: 83, nyaman: 88, awet: 74 },
          coordY: 26,
        },
      ],
    });

    assert.equal(audited.headline, "MacBook Air M2 lebih murah, tapi RAM 8GB bikin sesak.");
    assert.deepEqual(audited.clarifierQuestions, ["Sering buka banyak tab?", "Butuh layar OLED?"]);
    // Locked deterministic TCO math & citations must NEVER drift
    assert.equal(audited.items[0].scores.hemat, 91);
    assert.equal(audited.items[0].coords.x, 82);
    assert.deepEqual(audited.items[0].citation, { sourceIndices: [0], verified: true });
    // Audited fields applied cleanly
    assert.equal(audited.items[0].scores.awet, 74);
    assert.equal(audited.items[0].coords.y, 26);
    assert.equal(audited.items[0].reality, "Buka Chrome + Figma langsung swap ke SSD.");
  });

  it("never lets pending audit text survive as a final result", () => {
    const pendingItem = (id: string) =>
      makeItem({ id, name: id, ...PENDING_AUDIT_TEXT });
    const pass1 = ComparisonDatasetSchema.parse({
      tag: "Tech",
      headline: PENDING_AUDIT_TEXT.headline,
      auditStatus: "pending",
      rowLabels: [
        { key: "a", label: "A" },
        { key: "b", label: "B" },
      ],
      items: [pendingItem("satu"), pendingItem("dua")],
    });
    const patch = (id: string) => ({
      id,
      vibeLine: "Oke",
      claim: "Klaim asli",
      reality: "Faktanya",
    });
    const hasPendingText = (ds: unknown) =>
      Object.values(PENDING_AUDIT_TEXT).some((text) =>
        JSON.stringify(ds).includes(JSON.stringify(text))
      );
    assert.ok(hasPendingText(pass1));

    const done = mergeAuditIntoDataset(pass1, {
      headline: "Satu menang",
      itemAudits: [patch("satu"), patch("dua")],
    });
    assert.equal(done.auditStatus, "done");
    assert.deepEqual(done.items[0].realitySourceIndices, []);

    const partial = mergeAuditIntoDataset(pass1, {
      headline: "Satu menang",
      itemAudits: [patch("satu")],
    });
    assert.equal(partial.auditStatus, "partial");
    assert.equal(partial.items[1].claim, UNAUDITED_TEXT.claim);

    const noVerdict = mergeAuditIntoDataset(pass1, {
      headline: " ",
      itemAudits: [patch("satu"), patch("dua")],
    });
    assert.equal(noVerdict.auditStatus, "partial");

    const failed = settleAudit(pass1, false);
    assert.equal(failed.auditStatus, "failed");

    for (const ds of [done, partial, noVerdict, failed]) {
      assert.equal(hasPendingText(ds), false);
      ComparisonDatasetSchema.parse(ds);
    }

    // Retrying completes what was missing and keeps what already worked
    const retried = mergeAuditIntoDataset(partial, {
      headline: "Satu menang",
      itemAudits: [patch("dua")],
    });
    assert.equal(retried.auditStatus, "done");
  });

  it("maps every preset cardBg and swatch to an adaptive dark-safe token", () => {
    for (const card of PRESET_CARDS) {
      const mapped = getAdaptiveSwatch(card.cardBg);
      assert.ok(
        mapped.startsWith("var(--"),
        `Expected preset ${card.key} cardBg (${card.cardBg}) to map to a CSS token, got ${mapped}`
      );
    }
    for (const hex of ["#DCE7F5", "#F3DCE0", "#F3E4B8", "#DDEBE4", "#EEF3FA", "#EDF5F1", "#FBF3F4"]) {
      assert.ok(getAdaptiveSwatch(hex).startsWith("var(--"));
    }
    assert.equal(getAdaptiveSwatch("#ABCDEF"), "light-dark(#ABCDEF, #22262B)");
  });

  it("hashes full base64 image payloads without colliding on shared 2000-char headers", () => {
    const sharedHeader = "A".repeat(2500);
    const imgA = sharedHeader + "PRODUCT_A_PRICE_100K";
    const imgB = sharedHeader + "PRODUCT_B_PRICE_250K";

    assert.notEqual(hashImageBase64(imgA), hashImageBase64(imgB));
    assert.equal(hashImageBase64(imgA), hashImageBase64(sharedHeader + "PRODUCT_A_PRICE_100K"));
  });

  it("keeps long screenshots readable while bounding canvas size", () => {
    // Native phone-width captures are untouched, including long scrolling ones
    assert.deepEqual(fitScreenshotSize(1080, 2400), { width: 1080, height: 2400, scaled: false });
    assert.deepEqual(fitScreenshotSize(1080, 8000), { width: 1080, height: 8000, scaled: false });
    // Camera photos shrink by the shorter side, in either orientation
    assert.deepEqual(fitScreenshotSize(3000, 4000), { width: 1080, height: 1440, scaled: true });
    assert.deepEqual(fitScreenshotSize(4000, 3000), { width: 1440, height: 1080, scaled: true });
    // Extreme captures are bounded by area
    const extreme = fitScreenshotSize(1080, 20000);
    assert.ok(extreme.width * extreme.height <= 10_100_000);
    assert.ok(extreme.width > 700);
  });

  describe("sanitizeProductItem", () => {
    const rtx5090 = {
      id: "asus-astral-rtx-5090",
      name: "ASUS ROG Astral RTX 5090",
      swatch: "#DDEBE4",
      tagPrice: "Rp 65.000.000",
      realPrice: "Rp 65.000.000",
      scores: { balanced: 70, hemat: 20, nyaman: 97, awet: 90 },
      coords: { x: 5, y: 95 },
      vibeLine: "Kencang banget, mahal banget",
      good: ["Performa paling tinggi"],
      minus: "Harganya jauh di atas",
      claim: 'Klaim: "Tercepat"',
      reality: "Memang cepat, tapi boros listrik",
      rows: { vram: "32GB" },
    };

    it("keeps a contender whose map position is out of range", () => {
      assert.equal(ProductItemSchema.safeParse(rtx5090).success, false);
      const item = ProductItemSchema.parse(sanitizeProductItem(rtx5090, 3, "#DDEBE4"));
      assert.equal(item.coords.x, 12);
      // Best quality belongs at the top (small y), not clamped to the bottom
      assert.equal(item.coords.y, 14);
      assert.equal(item.claim, rtx5090.claim);
    });

    it("leaves a valid position alone", () => {
      const raw = { ...rtx5090, coords: { x: 60, y: 30 } };
      assert.deepEqual(sanitizeProductItem(raw, 3, "#DDEBE4").coords, { x: 60, y: 30 });
    });

    it("repairs missing or mistyped fields without inventing an audit", () => {
      const item = ProductItemSchema.parse(
        sanitizeProductItem(
          { name: "Palit", good: [null, ""], longTermIssues: null, variantAssumed: null, rows: { vram: 16, tdp: null } },
          1,
          "#F3DCE0"
        )
      );
      assert.equal(item.id, "opsi-2");
      assert.equal(item.claim, UNAUDITED_TEXT.claim);
      assert.deepEqual(item.rows, { vram: "16" });
    });

    it("still rejects an answer without a product name", () => {
      for (const raw of [null, "maaf", {}, { ...rtx5090, name: " " }]) {
        const item = sanitizeProductItem(raw, 0, "#DCE7F5");
        assert.equal(ProductItemSchema.safeParse(item).success, false);
      }
    });
  });

  it("sanitizes zero/null costData fields cleanly before Zod validation", () => {
    const samples: Array<Record<string, unknown>> = [
      { tagPriceIdr: 9800000, netQty: 0 },
      { tagPriceIdr: 9800000, usageMonths: 0 },
      { tagPriceIdr: 9800000, netQty: null, unit: null },
      { tagPriceIdr: 9800000, refillPriceIdr: 0 },
    ];

    for (const raw of samples) {
      const cleaned = sanitizeCostData(raw);
      const parsed = CostBreakdownSchema.safeParse(cleaned);
      assert.equal(parsed.success, true, `Expected sanitized ${JSON.stringify(raw)} to pass schema`);
      assert.equal(cleaned?.tagPriceIdr, 9800000);
    }

    // Valid complete costData remains untouched
    const valid = {
      tagPriceIdr: 139000,
      netQty: 30,
      unit: "g",
      refillPriceIdr: 0,
      monthlyExtraIdr: 0,
      usageMonths: 2,
    };
    assert.deepEqual(sanitizeCostData(valid), valid);
  });
});
