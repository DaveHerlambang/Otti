const VARIANT_WORDS = new Set([
  "pro",
  "max",
  "plus",
  "mini",
  "ultra",
  "lite",
  "air",
  "se",
  "fe",
  "ii",
  "iii",
  "iv",
]);

const FILLER_WORDS = new Set([
  "yang",
  "dan",
  "atau",
  "untuk",
  "dengan",
  "dari",
  "the",
  "harga",
  "rp",
  "mulai",
  "sekitar",
  "edition",
  "series",
  "versi",
  "standar",
  "original",
  "official",
]);

const UNIT = "(?:g|gr|gram|kg|ml|l|liter|gb|tb|mah|w|watt|hz|cm|mm|inch|inci|pcs)";
// Sizes and capacities describe the variant, not the product identity
const SIZE_RE = new RegExp(
  `\\b\\d+\\s*/\\s*\\d+\\s*(?:gb|tb)?\\b|\\b\\d+(?:[.,]\\d+)?\\s*${UNIT}\\b|\\bspf\\s*\\d+\\+*|\\bpa\\++`,
  "g"
);

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(SIZE_RE, " ")
    .replace(/([a-z0-9])\+/g, "$1 plus ");
}

function tokenize(text: string): string[] {
  // Keeps "1.500.000" and "1.5" whole so digits never merge into a model number
  return text.match(/[a-z0-9]+(?:[.,][0-9]+)*/g) ?? [];
}

export function extractNameWords(name: string): string[] {
  const words: string[] = [];
  for (const raw of normalize(name.replace(/\([^)]*\)/g, " ")).split(/\s+/)) {
    const tokens = tokenize(raw);
    const joined = tokens.join("");
    // "WH-1000XM5" is one model number, "anti-aging" is two words
    if (/\d/.test(joined)) words.push(joined);
    else words.push(...tokens);
  }
  return words.filter((w) => w.length >= 2 || /\d/.test(w));
}

/** Indexes right after each place where `word` appears as a whole word. */
function findWordEnds(word: string, tokens: string[]): number[] {
  const ends: number[] = [];
  for (let start = 0; start < tokens.length; start++) {
    let joined = "";
    for (let end = start; end < Math.min(start + 3, tokens.length); end++) {
      joined += tokens[end];
      // Spelling varies ("WH-1000XM5", "WH1000XM5"), but bare numbers never merge
      if (joined === word && (end === start || /[a-z]/.test(joined))) {
        ends.push(end + 1);
      }
    }
  }
  return ends;
}

export function textHasWord(word: string, text: string): boolean {
  return findWordEnds(word, tokenize(normalize(text))).length > 0;
}

/**
 * Whether a source sentence talks about this exact product. Model numbers and variant
 * words must match as whole words, so "Galaxy A35" or "iPhone 15 Pro" never count as a
 * source for "Galaxy A55" or "iPhone 15". Says nothing about the price being right.
 */
export function sentenceMentionsProduct(
  productName: string,
  sentence: string
): boolean {
  const words = extractNameWords(productName);
  const tokens = tokenize(normalize(sentence));
  const strict = words.filter((w) => /\d/.test(w) || VARIANT_WORDS.has(w));
  const ordinary = words.filter(
    (w) => !strict.includes(w) && !FILLER_WORDS.has(w)
  );
  if (strict.length + ordinary.length === 0) return false;
  if (!strict.every((w) => findWordEnds(w, tokens).length > 0)) return false;

  const hits = ordinary.filter((w) => findWordEnds(w, tokens).length > 0).length;
  const hasModelNumber = strict.some((w) => /\d/.test(w));
  const needed = hasModelNumber
    ? Math.min(1, ordinary.length)
    : ordinary.length <= 2
      ? ordinary.length
      : Math.max(2, Math.ceil(ordinary.length * 0.6));
  if (hits < needed) return false;

  const lastWord = words[words.length - 1];
  const lastWordEnds = findWordEnds(lastWord, tokens);
  return (
    lastWordEnds.length === 0 ||
    lastWordEnds.some((end) => {
      const next = tokens[end];
      return !next || !VARIANT_WORDS.has(next) || words.includes(next);
    })
  );
}
