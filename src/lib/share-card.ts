/**
 * Everything a share link stores and shows: only what the user typed or confirmed.
 * Prices, scores, claims and sources never leave the browser of whoever asked.
 */
export interface ShareCard {
  kind: "compare" | "discover";
  names: string[];
  query?: string;
  priority?: string;
  budget?: string;
}

export interface SharedCard extends ShareCard {
  id: string;
  createdAt: string;
  /** Links made before v1.2.0 were promised to be permanent and have no expiry. */
  expiresAt: string | null;
}

export const SHARE_LIMITS = {
  name: 80,
  query: 200,
  priority: 160,
  budget: 40,
} as const;

const SHARE_TTL_MS = 90 * 24 * 60 * 60 * 1000;

const URL_RE =
  /(?:https?:\/\/|www\.)\S+|\b(?:[a-z0-9-]+\.)+(?:com|id|net|org|io|co|app|shop|store|xyz|me|link|site|ee|ly|gg)\b\S*/gi;

export function cleanShareText(raw: unknown, maxLength: number): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/\p{C}/gu, " ")
    .replace(URL_RE, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength)
    .trim();
}

/** Cleans untrusted input into a card, or returns null when too little is left. */
export function toShareCard(raw: {
  kind?: unknown;
  names?: unknown;
  query?: unknown;
  priority?: unknown;
  budget?: unknown;
}): ShareCard | null {
  const budget = cleanShareText(raw.budget, SHARE_LIMITS.budget) || undefined;

  if (raw.kind === "discover") {
    const query = cleanShareText(raw.query, SHARE_LIMITS.query);
    if (query.length < 3) return null;
    return { kind: "discover", names: [], query, budget };
  }

  const names = (Array.isArray(raw.names) ? raw.names : [])
    .map((name) => cleanShareText(name, SHARE_LIMITS.name))
    .filter((name) => name.length >= 2)
    .slice(0, 4);
  if (names.length < 2) return null;
  return {
    kind: "compare",
    names,
    priority: cleanShareText(raw.priority, SHARE_LIMITS.priority) || undefined,
    budget,
  };
}

export function buildShareDocument(id: string, card: ShareCard, now: number) {
  return {
    id,
    isShared: true,
    card,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + SHARE_TTL_MS).toISOString(),
  };
}

/**
 * Reads a stored share. Documents from before v1.2.0 hold a full result: only the
 * product names are taken from them, the rest stays hidden in storage.
 */
export function readShareDocument(
  id: string,
  raw: Record<string, unknown> | undefined,
  now: number
): SharedCard | null {
  if (!raw) return null;
  const createdAt = typeof raw.createdAt === "string" ? raw.createdAt : "";

  if (raw.card && typeof raw.card === "object") {
    const expiresAt = typeof raw.expiresAt === "string" ? raw.expiresAt : "";
    if (!(Date.parse(expiresAt) > now)) return null;
    const card = toShareCard(raw.card);
    return card && { ...card, id, createdAt, expiresAt };
  }

  const items = (raw.dataset as { items?: unknown } | undefined)?.items;
  if (!Array.isArray(items)) return null;
  const card = toShareCard({
    kind: "compare",
    names: items.map((it) => (it as { name?: unknown } | null)?.name),
  });
  return card && { ...card, id, createdAt, expiresAt: null };
}

export function describeShare(card: ShareCard): string {
  return card.kind === "discover"
    ? `Lagi cari: ${card.query}`
    : card.names.join(" vs ");
}

const PREFILL_PREFIX = "#adu?";

/** A hash instead of a query string keeps the text out of server logs. */
export function buildPrefillHash(card: ShareCard): string {
  const params = new URLSearchParams({ kind: card.kind });
  for (const name of card.names) params.append("name", name);
  if (card.query) params.set("query", card.query);
  if (card.priority) params.set("priority", card.priority);
  if (card.budget) params.set("budget", card.budget);
  return PREFILL_PREFIX + params.toString();
}

export function parsePrefillHash(hash: string): ShareCard | null {
  if (!hash.startsWith(PREFILL_PREFIX)) return null;
  const params = new URLSearchParams(hash.slice(PREFILL_PREFIX.length));
  return toShareCard({
    kind: params.get("kind"),
    names: params.getAll("name"),
    query: params.get("query"),
    priority: params.get("priority"),
    budget: params.get("budget"),
  });
}
