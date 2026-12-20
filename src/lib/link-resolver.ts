const OPAQUE_SHORTLINK_HOSTS = new Set([
  "shp.ee",
  "id.shp.ee",
  "s.shopee.co.id",
  "vt.tiktok.com",
  "vm.tiktok.com",
  "s.lazada.co.id",
]);

const GATED_MARKETPLACE_HOSTS = new Set([
  "shopee.co.id",
  "www.shopee.co.id",
  "m.shopee.co.id",
  "tiktok.com",
  "www.tiktok.com",
  "shop-id.tokopedia.com",
]);

const GENERIC_TITLES = [
  "shopee",
  "tiktok",
  "tokopedia",
  "lazada",
  "login",
  "masuk",
  "just a moment",
  "access denied",
  "attention required",
  "captcha",
  "verify",
  "robot",
  "404",
  "not found",
  "error",
];

function isHttpUrl(text: string): boolean {
  try {
    const u = new URL(text.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function cleanSlugToTitle(rawSlug: string): string | null {
  const decoded = decodeURIComponent(rawSlug)
    // Strip Shopee "-i.<shopId>.<itemId>" suffix
    .replace(/-i\.\d+\.\d+$/i, "")
    // Strip trailing pure numeric/hash IDs like "-12345678"
    .replace(/[-_](?:p|i|dp)?\d{5,}$/i, "")
    .replace(/[-_+]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Must contain real alphabetic words, not just IDs or generic words
  const words = decoded.split(" ").filter((w) => /[a-zA-Z]{2,}/.test(w));
  if (words.length < 2 || decoded.length < 6) return null;

  const lower = decoded.toLowerCase();
  if (
    ["product", "item", "shop", "store", "detail", "index", "home"].includes(
      lower
    )
  ) {
    return null;
  }

  return decoded.slice(0, 120);
}

/**
 * Extracts a human-readable product title from a URL path slug when present.
 * Works cleanly for desktop Shopee (`shopee.co.id/Nama-Produk-i.123.456`),
 * Tokopedia (`tokopedia.com/toko/nama-produk`), Sociolla, Blibli, etc.
 * Returns null for opaque ID-only URLs like `shopee.co.id/product/123/456`.
 */
export function extractTitleFromUrlSlug(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const segments = url.pathname
      .split("/")
      .map((s) => s.trim())
      .filter(Boolean);

    if (segments.length === 0) return null;

    // Shopee:
    // - Desktop slug: /Wardah-Glasting-Liquid-Lip-i.123.456
    // - Mobile opaque: /product/1581459185/45317587698 (NO title!)
    if (host.endsWith("shopee.co.id")) {
      if (segments[0]?.toLowerCase() === "product") return null;
      const slugSeg = segments.find((s) => /-i\.\d+\.\d+$/i.test(s));
      return slugSeg ? cleanSlugToTitle(slugSeg) : null;
    }

    // Tokopedia: /<shop-slug>/<product-slug>
    if (host === "tokopedia.com" || host.endsWith(".tokopedia.com")) {
      if (segments.length >= 2 && segments[0] !== "p") {
        return cleanSlugToTitle(segments[1]);
      }
      return null;
    }

    // Blibli: /p/<product-slug>/ps--...
    if (host.endsWith("blibli.com")) {
      const pIdx = segments.indexOf("p");
      if (pIdx !== -1 && segments[pIdx + 1]) {
        return cleanSlugToTitle(segments[pIdx + 1]);
      }
    }

    // General e-commerce / review / brand URLs: pick longest meaningful segment
    const candidates = segments
      .map((seg) => cleanSlugToTitle(seg))
      .filter((s): s is string => Boolean(s));
    if (candidates.length === 0) return null;
    return candidates.sort((a, b) => b.length - a.length)[0];
  } catch {
    return null;
  }
}

async function followRedirectsOnly(
  startUrl: string,
  maxHops = 3
): Promise<string> {
  let current = startUrl;
  for (let i = 0; i < maxHops; i++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(current, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; CekDuluBot/1.0)",
        },
      });
      const loc = res.headers.get("location");
      // Cancel body stream immediately; we only inspect redirect Location
      res.body?.cancel().catch(() => {});
      if (res.status >= 300 && res.status < 400 && loc) {
        current = new URL(loc, current).toString();
        continue;
      }
      break;
    } catch {
      break;
    } finally {
      clearTimeout(timer);
    }
  }
  return current;
}

async function fetchOpenPageTitle(url: string): Promise<string | null> {
  try {
    const host = new URL(url).hostname.toLowerCase();
    // Skip marketplaces known to gate automated HTTP requests behind login walls
    if (
      OPAQUE_SHORTLINK_HOSTS.has(host) ||
      GATED_MARKETPLACE_HOSTS.has(host)
    ) {
      return null;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(url, {
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; CekDuluBot/1.0)",
          Accept: "text/html",
        },
      });
      if (!res.ok) return null;
      const contentType = res.headers.get("content-type") ?? "";
      if (!contentType.includes("text/html")) return null;

      // Read only the first ~24KB to inspect <title> / og:title
      const reader = res.body?.getReader();
      if (!reader) return null;
      let html = "";
      while (html.length < 24000) {
        const { done, value } = await reader.read();
        if (done) break;
        html += new TextDecoder().decode(value);
      }
      reader.cancel().catch(() => {});

      const ogMatch = html.match(
        /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i
      );
      const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
      const raw = (ogMatch?.[1] ?? titleMatch?.[1] ?? "")
        .replace(/\s+/g, " ")
        .trim();

      if (raw.length < 5) return null;
      const lower = raw.toLowerCase();
      if (GENERIC_TITLES.some((g) => lower === g || lower.startsWith(`${g} `))) {
        return null;
      }
      return raw.slice(0, 120);
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

export interface ResolvedItemResult {
  original: string;
  resolved: string;
  wasUrl: boolean;
  unreadable: boolean;
  sourceUrl?: string;
  isOpenUrl?: boolean;
}

export function isOpenReadableUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return (
      !OPAQUE_SHORTLINK_HOSTS.has(host) && !GATED_MARKETPLACE_HOSTS.has(host)
    );
  } catch {
    return false;
  }
}

/**
 * Resolves a single user input string (either plain product name or URL).
 * If it's a URL whose product title cannot be read (e.g. `id.shp.ee/...`
 * redirecting to opaque `/product/<shop>/<item>`), marks `unreadable: true`
 * so the caller refuses cleanly instead of letting the LLM hallucinate.
 */
export async function resolveItemInput(
  rawInput: string
): Promise<ResolvedItemResult> {
  const trimmed = rawInput.trim();
  if (!isHttpUrl(trimmed)) {
    return {
      original: trimmed,
      resolved: trimmed,
      wasUrl: false,
      unreadable: false,
    };
  }

  // 1. Check if the URL itself already has a readable slug
  const directSlug = extractTitleFromUrlSlug(trimmed);
  if (directSlug) {
    const open = isOpenReadableUrl(trimmed);
    return {
      original: trimmed,
      resolved: directSlug,
      wasUrl: true,
      unreadable: false,
      sourceUrl: open ? trimmed : undefined,
      isOpenUrl: open,
    };
  }

  // 2. Follow standard HTTP redirects (e.g. shortlinks -> full URL)
  const finalUrl = await followRedirectsOnly(trimmed);
  const redirectedSlug = extractTitleFromUrlSlug(finalUrl);
  if (redirectedSlug) {
    const open = isOpenReadableUrl(finalUrl);
    return {
      original: trimmed,
      resolved: redirectedSlug,
      wasUrl: true,
      unreadable: false,
      sourceUrl: open ? finalUrl : undefined,
      isOpenUrl: open,
    };
  }

  // 3. For open non-gated web pages, check <title> / og:title
  const pageTitle = await fetchOpenPageTitle(finalUrl);
  if (pageTitle) {
    const open = isOpenReadableUrl(finalUrl);
    return {
      original: trimmed,
      resolved: pageTitle,
      wasUrl: true,
      unreadable: false,
      sourceUrl: open ? finalUrl : undefined,
      isOpenUrl: open,
    };
  }

  return {
    original: trimmed,
    resolved: trimmed,
    wasUrl: true,
    unreadable: true,
  };
}

/**
 * Checks pasted free-text for opaque shortlinks when the user pasted ONLY URLs
 * without product descriptions alongside them.
 */
export async function resolvePastedText(rawText: string): Promise<{
  resolvedText: string;
  unreadableUrls: string[];
  openUrls: string[];
}> {
  const urlRegex = /https?:\/\/[^\s)]+/gi;
  const foundUrls = rawText.match(urlRegex) ?? [];
  if (foundUrls.length === 0) {
    return { resolvedText: rawText, unreadableUrls: [], openUrls: [] };
  }

  const uniqueUrls = Array.from(new Set(foundUrls)).slice(0, 6);
  const results = await Promise.all(uniqueUrls.map(resolveItemInput));

  let resolvedText = rawText;
  const unreadableUrls: string[] = [];
  const openUrls: string[] = [];

  for (const r of results) {
    if (r.unreadable) {
      unreadableUrls.push(r.original);
    } else {
      if (r.wasUrl && r.resolved !== r.original) {
        resolvedText = resolvedText.replaceAll(r.original, r.resolved);
      }
      if (r.isOpenUrl && r.sourceUrl) {
        openUrls.push(r.sourceUrl);
      }
    }
  }

  // Strip all URLs to see if user still wrote meaningful product text alongside them
  const nonUrlText = rawText.replace(urlRegex, "").replace(/\s+/g, " ").trim();
  const hasDescriptiveText = nonUrlText.length >= 15;

  return {
    resolvedText,
    unreadableUrls: hasDescriptiveText ? [] : unreadableUrls,
    openUrls: openUrls.slice(0, 4),
  };
}
