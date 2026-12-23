import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sentenceMentionsProduct } from "./source-match.ts";

describe("sentenceMentionsProduct", () => {
  const cases: Array<[product: string, sentence: string, expected: boolean]> = [
    // The three cases from the audit of v1.1.x
    ["Samsung Galaxy A55", "Samsung Galaxy A35 dijual Rp 4.499.000 di toko resmi.", false],
    ["Samsung Galaxy A55", "Samsung Galaxy A55 dijual Rp 5.999.000 di toko resmi.", true],
    ["LG C3", "LG C3 dijual Rp 15.000.000 di marketplace.", true],

    // Variants are different products, in both directions
    ["iPhone 15", "iPhone 15 Pro dibanderol Rp 20.999.000.", false],
    ["iPhone 15 Pro", "iPhone 15 dibanderol Rp 14.999.000.", false],
    ["iPhone 15 Pro", "iPhone 15 Pro Max dibanderol Rp 24.999.000.", false],
    ["iPhone 15", "Harga iPhone 15 dan iPhone 15 Pro turun bulan ini.", true],
    ["Apple AirPods", "Apple AirPods Max dijual Rp 8.999.000.", false],
    ["Galaxy S24+", "Samsung Galaxy S24 dijual Rp 12.999.000.", false],
    ["Galaxy S24+", "Samsung Galaxy S24 Plus dijual Rp 14.999.000.", true],

    // Model numbers are whole words, and digits in prices never count
    ["Keychron K2", "Keychron K20 punya layout berbeda.", false],
    ["iPhone 15", "iPhone lama dijual mulai Rp 1.5 juta.", false],
    ["Sony WH-1000XM5", "Sony WH1000XM5 dijual Rp 4.500.000.", true],
    ["Sony WH1000XM5", "Harga Sony WH-1000XM5 sekitar Rp 4.500.000.", true],

    // Sizes describe the variant, so a source may leave them out
    ["Skintific 5X Ceramide Gel 30g", "Skintific 5X Ceramide Gel dijual Rp95.000.", true],
    ["MacBook Air M2 8GB/256GB", "MacBook Air M2 dijual Rp 13.499.000.", true],
    ["Samsung Galaxy A55 5G (8/256GB)", "Samsung Galaxy A55 dijual Rp 5.999.000.", true],
    ["Azarine Hydrasoothe Sunscreen Gel SPF 45 PA++++", "Azarine Hydrasoothe Sunscreen Gel dijual Rp 65.000.", true],

    // Names without a model number need more than the brand
    ["Somethinc Copy Paste Cushion", "Somethinc Niacinamide Serum dijual Rp 115.000.", false],
    ["Somethinc Copy Paste Cushion", "Somethinc Copy Paste Cushion dijual Rp 185.000.", true],
    ["Logitech Lift", "Logitech G304 dijual Rp 499.000.", false],
  ];

  for (const [product, sentence, expected] of cases) {
    it(`${expected ? "accepts" : "rejects"} "${sentence}" for ${product}`, () => {
      assert.equal(sentenceMentionsProduct(product, sentence), expected);
    });
  }
});
