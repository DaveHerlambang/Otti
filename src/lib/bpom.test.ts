import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkBpomList, describeBpomReason } from "./bpom.ts";
import { BPOM_ENTRIES } from "./bpom-list.ts";

const resultOf = (name: string) => checkBpomList(name, "skincare").result;

describe("BPOM list", () => {
  it("finds every listed product under its own name", () => {
    for (const { product } of BPOM_ENTRIES) assert.equal(resultOf(product), "listed", product);
  });

  it("sees through sizes, spelling and Indonesian or English words", () => {
    for (const name of ["Tabita Glow Daily Cream 15g", "tabita glow krim daily original", "HN Night Cream", "SW Glows Night Cream"]) {
      assert.equal(resultOf(name), "listed", name);
    }
  });

  it("only warns about another product of the same brand", () => {
    for (const name of ["Tabita Facial Soap", "Brasov Nail Polish No.101", "Maxie Day Cream", "Sadoer Collagen Mask"]) {
      assert.equal(resultOf(name), "similar", name);
    }
  });

  it("leaves honest products with everyday words alone", () => {
    for (const name of [
      "Rose All Day The Realest Lightweight Compact Powder",
      "Somethinc Retinol Night Serum",
      "Retinol Night Serum Avoskin",
      "Wardah Lightening Night Cream",
      "Skintific 5X Ceramide Barrier Moisture Gel",
      "Herbal Essences Shampoo",
      "Acnes White Cleanser",
      "Natural Republic Aloe Vera 92%",
      "Cream Night Pond's",
      "Dr. Jart+ Cicapair",
      "Collagen Plus Drink",
    ]) {
      assert.equal(resultOf(name), "none", name);
    }
  });

  it("stays out of categories it knows nothing about", () => {
    assert.equal(checkBpomList("Brasov Kipas Angin", "daily_gear").result, "none");
    assert.equal(checkBpomList("Tabita Daily Cream", "gadget").result, "none");
    assert.equal(checkBpomList("Tabita Daily Cream", "other").result, "listed");
  });

  it("explains why a product is listed", () => {
    const reason = describeBpomReason(checkBpomList("Maxie Beautiful Night Cream").entry!);
    assert.match(reason, /mometason furoat.*sudah dicabut/);
  });
});
