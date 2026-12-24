import type { ComparisonDataset, ProductItem } from "./schema";
import { formatIdr } from "./rupiah.ts";

/** Test fixture: a complete product, so each test only states what it is about. */
export function makeItem(overrides: Partial<ProductItem>): ProductItem {
  return {
    id: "item-1",
    name: "Test Item",
    swatch: "#DCE7F5",
    tagPrice: formatIdr(overrides.costData?.tagPriceIdr ?? 100_000),
    realPrice: "Rp 100.000",
    scores: { balanced: 80, hemat: 70, nyaman: 80, awet: 80 },
    coords: { x: 50, y: 35 },
    vibeLine: "Solid",
    good: ["Bagus"],
    minus: "Lumayan",
    claim: "Klaim",
    reality: "Realita",
    rows: { a: "1", b: "2" },
    ...overrides,
  };
}

export function makeDataset(
  items: ProductItem[],
  overrides: Partial<ComparisonDataset> = {}
): ComparisonDataset {
  return {
    tag: "Test",
    headline: "Test",
    rowLabels: [
      { key: "a", label: "A" },
      { key: "b", label: "B" },
    ],
    items,
    ...overrides,
  };
}
