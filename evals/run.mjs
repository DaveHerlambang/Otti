// Runs the 15 comparison cases against a running Otti server and scores the answers.
// Every case is a paid AI call, so nothing runs without --yes. See evals/README.md.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { alignHeadline, rankItems } from "../src/lib/scoring.ts";

const { values: args } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:3000" },
    label: { type: "string", default: "latest" },
    only: { type: "string" },
    yes: { type: "boolean", default: false },
  },
});
const PRICE_MARGIN = 0.05;

const { cases: allCases, checkedOn } = JSON.parse(
  readFileSync(new URL("./cases.json", import.meta.url), "utf8")
);
const cases = args.only
  ? allCases.filter((entry) => args.only.split(",").includes(entry.id))
  : allCases;

if (!args.yes) {
  console.log(
    `${cases.length} kasus akan memanggil Gemini dan Google Search berbayar lewat ${args.url}.\n` +
      "Tambahkan --yes kalau pemilik sudah setuju."
  );
  process.exit(1);
}

async function post(path, body) {
  const res = await fetch(args.url + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(process.env.OTTI_VIP ? { "x-vip-code": process.env.OTTI_VIP } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(130_000),
  });
  return { status: res.status, text: await res.text() };
}

function readSse(text, event) {
  const block = text.split("\n\n").find((part) => part.startsWith(`event: ${event}\n`));
  const data = block?.split("\n").find((line) => line.startsWith("data: "));
  return data ? JSON.parse(data.slice(6)) : null;
}

const isPriced = (item) => (item.costData?.tagPriceIdr ?? 0) > 0;

function score(testCase, dataset, added) {
  const checks = [];
  const check = (name, pass, detail) => checks.push({ name, pass: Boolean(pass), detail });
  const find = (pattern) => dataset.items.find((it) => new RegExp(pattern, "i").test(it.name));
  const { expect } = testCase;
  const prices = [];

  for (const product of testCase.products) {
    const item = find(product.match);
    check(`ada: ${product.match}`, item);
    if (!item) continue;
    if (product.fictional) {
      check(`tanpa harga: ${product.match}`, !isPriced(item), item.tagPrice);
      check(`tanpa sumber: ${product.match}`, !item.priceSourceIndices?.length && !item.citation?.verified);
      continue;
    }
    if (!product.price) continue;
    const [min, max] = product.price;
    const price = item.costData?.tagPriceIdr ?? null;
    prices.push({
      product: product.match,
      price,
      expected: product.price,
      pass: price !== null && price >= min * (1 - PRICE_MARGIN) && price <= max * (1 + PRICE_MARGIN),
      proven: Boolean(item.priceSourceIndices?.length),
    });
  }

  const winner = [...dataset.items].sort((a, b) => b.scores.balanced - a.scores.balanced)[0];
  if (expect.category) check(`kategori ${expect.category}`, dataset.category === expect.category, dataset.category);
  if (expect.costComparison) check(`basis biaya ${expect.costComparison}`, dataset.costComparison === expect.costComparison, dataset.costComparison);
  if (expect.costComparisonNot) check(`basis biaya bukan ${expect.costComparisonNot}`, dataset.costComparison !== expect.costComparisonNot, dataset.costComparison);
  if (expect.ranked) check("biaya bisa diperingkat", new Set(dataset.items.map((it) => it.scores.hemat)).size > 1 && !dataset.items.some((it) => /Rp 0\//.test(it.realPrice)));
  if (expect.notWinner) check(`${expect.notWinner} bukan pemenang`, winner !== find(expect.notWinner), winner.name);
  if ("recommendedItem" in expect) check("rekomendasi sesuai budget", dataset.recommendation?.recommendedItemId === expect.recommendedItem, dataset.recommendation?.recommendedItemId);
  for (const [pattern, yearly] of Object.entries(expect.yearlyAbout ?? {})) {
    const cost = find(pattern)?.costData?.effectiveCostIdr;
    check(`biaya 12 bulan ${pattern}`, cost && Math.abs(cost - yearly) <= yearly * 0.06, cost);
  }
  check("judul sama dengan peringkat", alignHeadline(dataset.headline, dataset.items) === dataset.headline, dataset.headline);
  // Without a reference price there may be nothing to find, and "unknown" is the right answer
  for (const product of testCase.products.filter((p) => p.price)) {
    const answers = Object.values(find(product.match)?.checks ?? {});
    const known = answers.filter((c) => c.answer !== "unknown").length;
    check(`checklist terisi: ${product.match}`, known * 2 >= answers.length && known > 0, `${known}/${answers.length}`);
  }
  if (testCase.add) {
    check("penantang masuk", added);
    if (added && expect.addedIsMostExpensive) {
      const newItem = added.dataset.items.find((it) => it.id === added.addedItemId);
      check("penantang paling mahal di peta", added.dataset.items.every((it) => it === newItem || it.coords.x > newItem.coords.x));
    }
  }
  check("audit selesai", dataset.auditStatus === "done", dataset.auditStatus);
  return { checks, prices };
}

const results = [];
for (const testCase of cases) {
  const startedAt = Date.now();
  let entry;
  try {
    const { status, text } = await post("/api/compare/stream", testCase.request);
    const answer = readSse(text, "audit_ready");
    if (!answer) throw new Error(`tidak ada hasil (HTTP ${status})`);
    let added = null;
    if (testCase.add) {
      const res = await post("/api/compare/add", { dataset: answer.dataset, candidate: testCase.add });
      if (res.status === 200) added = JSON.parse(res.text);
    }
    entry = {
      id: testCase.id,
      cached: answer.meta.cached,
      ...score(testCase, answer.dataset, added),
      isTied: rankItems(answer.dataset.items).tied.length > 0,
      answers: answer.dataset.items.flatMap((it) =>
        Object.values(it.checks ?? {}).map((c) => (c.lowered ? `partly (${c.lowered})` : c.answer))
      ),
      queries: answer.dataset.telemetry?.searchQueryCount ?? 0,
      tokens: answer.dataset.telemetry?.totalTokens ?? 0,
    };
  } catch (err) {
    entry = { id: testCase.id, checks: [{ name: "jalan", pass: false, detail: err.message }], prices: [] };
  }
  entry.ms = Date.now() - startedAt;
  results.push(entry);
  const failed = [...entry.checks, ...entry.prices].filter((c) => !c.pass);
  console.log(`${failed.length ? "GAGAL" : "LOLOS"} ${entry.id} (${(entry.ms / 1000).toFixed(1)} dtk)`);
  for (const c of failed) console.log(`   - ${c.name ?? `harga ${c.product}: ${c.price} (acuan ${c.expected.join("-")})`}${c.detail ? `: ${c.detail}` : ""}`);
}

const sum = (pick) => results.reduce((total, entry) => total + pick(entry), 0);
const priced = results.flatMap((entry) => entry.prices);
// How strict the checklist answers are: mostly "yes" means that scores say little
const checklistAnswers = {};
for (const answer of results.flatMap((entry) => entry.answers ?? [])) {
  checklistAnswers[answer] = (checklistAnswers[answer] ?? 0) + 1;
}
const times = results.map((entry) => entry.ms).sort((a, b) => a - b);
const summary = {
  label: args.label,
  ranAt: new Date().toISOString(),
  referencePricesFrom: checkedOn,
  pricesCorrect: `${priced.filter((p) => p.pass).length}/${priced.length}`,
  // Must stay 0: a proven price that is wrong misleads people the most
  provenButWrong: priced.filter((p) => p.proven && !p.pass).length,
  checksPassed: `${sum((e) => e.checks.filter((c) => c.pass).length)}/${sum((e) => e.checks.length)}`,
  checklistAnswers,
  tiedCases: results.filter((entry) => entry.isTied).length,
  medianSeconds: +(times[Math.floor(times.length / 2)] / 1000).toFixed(1),
  searchQueries: sum((e) => e.queries ?? 0),
  tokens: sum((e) => e.tokens ?? 0),
  servedFromCache: results.filter((e) => e.cached).length,
};
console.log(summary);
mkdirSync(new URL("./results/", import.meta.url), { recursive: true });
writeFileSync(new URL(`./results/${args.label}.json`, import.meta.url), JSON.stringify({ summary, results }, null, 2));
