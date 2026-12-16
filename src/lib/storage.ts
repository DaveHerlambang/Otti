import crypto from "crypto";
import { Firestore } from "@google-cloud/firestore";
import { getVercelWifAuthClient } from "./gcp-auth";
import type { ComparisonDataset, QuotaStatus } from "./schema";

const DAILY_IP_LIMIT = Math.max(1, Number(process.env.DAILY_IP_LIMIT ?? "2"));
const DAILY_GLOBAL_LIMIT = Math.max(
  1,
  Number(process.env.DAILY_GLOBAL_LIMIT ?? "30")
);
const DAILY_RECOMMEND_IP_LIMIT = Math.max(
  1,
  Number(process.env.DAILY_RECOMMEND_IP_LIMIT ?? "10")
);
const DAILY_RECOMMEND_GLOBAL_LIMIT = Math.max(
  1,
  Number(process.env.DAILY_RECOMMEND_GLOBAL_LIMIT ?? "120")
);
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

// ============================================================
// Firestore singleton (gracefully falls back to memory if unset)
// ============================================================
let firestoreClient: Firestore | null | undefined;

function getFirestore(): Firestore | null {
  if (firestoreClient !== undefined) return firestoreClient;

  const projectId = process.env.GCP_PROJECT_ID?.trim();
  const databaseId = process.env.FIRESTORE_DATABASE_ID?.trim() || undefined;
  const wifAuthClient = projectId ? getVercelWifAuthClient() : null;
  const clientEmail = process.env.GCP_CLIENT_EMAIL?.trim();
  const privateKey = process.env.GCP_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();

  if (!projectId) {
    firestoreClient = null;
    return null;
  }

  try {
    if (wifAuthClient) {
      firestoreClient = new Firestore({
        projectId,
        databaseId,
        authClient: wifAuthClient,
        preferRest: true,
      });
    } else if (clientEmail && privateKey) {
      firestoreClient = new Firestore({
        projectId,
        databaseId,
        credentials: {
          client_email: clientEmail,
          private_key: privateKey,
        },
        preferRest: true,
      });
    } else if (process.env.ENABLE_LOCAL_FIRESTORE === "true") {
      firestoreClient = new Firestore({
        projectId,
        databaseId,
        preferRest: true,
      });
    } else {
      firestoreClient = null;
    }
  } catch (err) {
    console.warn("[Otti] Firestore init failed, falling back to memory:", err);
    firestoreClient = null;
  }

  return firestoreClient;
}

export function getStorageBackend(): "firestore" | "memory" {
  return getFirestore() ? "firestore" : "memory";
}

// In-memory store for local dev / zero-config startup
const memoryCache = new Map<
  string,
  { dataset: ComparisonDataset; expiresAt: number }
>();
const memoryCounters = new Map<string, number>();

function getTodayKey(): string {
  // WIB (UTC+7) daily reset
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return now.toISOString().slice(0, 10);
}

function hashValue(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex").slice(0, 24);
}

export function isValidVipCode(code?: string | null): boolean {
  if (!code) return false;
  const normalized = code.trim().toUpperCase();
  if (!normalized) return false;
  const allowed = (process.env.VIP_CODES ?? "BESTIE,HR2026,RECRUITER")
    .split(",")
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);
  return allowed.includes(normalized);
}

export function buildCacheKey(parts: {
  mode: string;
  items?: string[];
  pastedText?: string;
  imageHashes?: string[];
  customPriority?: string;
  maxBudget?: string;
}): string {
  const normalized = JSON.stringify({
    mode: parts.mode,
    items: (parts.items ?? []).map((s) => s.trim().toLowerCase()).sort(),
    pastedText: (parts.pastedText ?? "").trim().toLowerCase(),
    imageHashes: (parts.imageHashes ?? []).sort(),
    customPriority: (parts.customPriority ?? "").trim().toLowerCase(),
    maxBudget: (parts.maxBudget ?? "").trim().toLowerCase(),
  });
  return "cmp_" + hashValue(normalized);
}

export async function getCachedComparison(
  cacheKey: string
): Promise<ComparisonDataset | null> {
  const db = getFirestore();
  if (db) {
    try {
      const snap = await db.collection("comparisons").doc(cacheKey).get();
      if (!snap.exists) return null;
      const data = snap.data() as
        | { dataset: ComparisonDataset; expiresAt: number }
        | undefined;
      if (!data || Date.now() > data.expiresAt) return null;
      return data.dataset;
    } catch (err) {
      console.warn("[CekDulu] Firestore cache read error:", err);
    }
  }

  const entry = memoryCache.get(cacheKey);
  if (!entry || Date.now() > entry.expiresAt) {
    memoryCache.delete(cacheKey);
    return null;
  }
  return entry.dataset;
}

export async function setCachedComparison(
  cacheKey: string,
  dataset: ComparisonDataset
): Promise<void> {
  const payload = {
    dataset,
    expiresAt: Date.now() + CACHE_TTL_MS,
    updatedAt: new Date().toISOString(),
  };

  const db = getFirestore();
  if (db) {
    try {
      await db.collection("comparisons").doc(cacheKey).set(payload);
      return;
    } catch (err) {
      console.warn("[CekDulu] Firestore cache write error:", err);
    }
  }

  memoryCache.set(cacheKey, {
    dataset: payload.dataset,
    expiresAt: payload.expiresAt,
  });
}

async function getCounter(docId: string): Promise<number> {
  const db = getFirestore();
  if (db) {
    try {
      const snap = await db.collection("rate_limits").doc(docId).get();
      if (!snap.exists) return 0;
      return Number(snap.data()?.count ?? 0);
    } catch (err) {
      console.warn("[CekDulu] Firestore counter read error:", err);
    }
  }
  return memoryCounters.get(docId) ?? 0;
}

async function incrementCounter(docId: string): Promise<number> {
  const db = getFirestore();
  if (db) {
    try {
      const ref = db.collection("rate_limits").doc(docId);
      const next = await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const current = snap.exists ? Number(snap.data()?.count ?? 0) : 0;
        const updated = current + 1;
        tx.set(
          ref,
          { count: updated, updatedAt: new Date().toISOString() },
          { merge: true }
        );
        return updated;
      });
      return next;
    } catch (err) {
      console.warn("[CekDulu] Firestore counter increment error:", err);
    }
  }

  const next = (memoryCounters.get(docId) ?? 0) + 1;
  memoryCounters.set(docId, next);
  return next;
}

export async function getQuotaStatus(
  ip: string,
  vipCode?: string | null
): Promise<QuotaStatus> {
  const isVip = isValidVipCode(vipCode);
  const day = getTodayKey();
  const ipKey = `ip_${day}_${hashValue(ip || "unknown")}`;
  const globalKey = `global_${day}`;

  const [ipUsed, globalUsed] = await Promise.all([
    getCounter(ipKey),
    getCounter(globalKey),
  ]);

  return {
    remaining: isVip ? DAILY_IP_LIMIT : Math.max(0, DAILY_IP_LIMIT - ipUsed),
    limit: DAILY_IP_LIMIT,
    globalRemaining: Math.max(0, DAILY_GLOBAL_LIMIT - globalUsed),
    globalLimit: DAILY_GLOBAL_LIMIT,
    isVip,
    storageBackend: getStorageBackend(),
  };
}

export async function checkAndConsumeQuota(
  ip: string,
  vipCode?: string | null
): Promise<{ allowed: boolean; reason?: "ip_limit" | "global_limit"; status: QuotaStatus }> {
  const current = await getQuotaStatus(ip, vipCode);
  if (current.isVip) {
    return { allowed: true, status: current };
  }

  if (current.globalRemaining <= 0) {
    return { allowed: false, reason: "global_limit", status: current };
  }

  if (current.remaining <= 0) {
    return { allowed: false, reason: "ip_limit", status: current };
  }

  const day = getTodayKey();
  const ipKey = `ip_${day}_${hashValue(ip || "unknown")}`;
  const globalKey = `global_${day}`;

  const [newIpUsed, newGlobalUsed] = await Promise.all([
    incrementCounter(ipKey),
    incrementCounter(globalKey),
  ]);

  return {
    allowed: true,
    status: {
      remaining: Math.max(0, DAILY_IP_LIMIT - newIpUsed),
      limit: DAILY_IP_LIMIT,
      globalRemaining: Math.max(0, DAILY_GLOBAL_LIMIT - newGlobalUsed),
      globalLimit: DAILY_GLOBAL_LIMIT,
      isVip: false,
      storageBackend: getStorageBackend(),
    },
  };
}

export async function checkAndConsumeRecommendQuota(
  ip: string,
  vipCode?: string | null
): Promise<{
  allowed: boolean;
  reason?: "ip_limit" | "global_limit";
}> {
  if (isValidVipCode(vipCode)) {
    return { allowed: true };
  }

  const day = getTodayKey();
  const ipKey = `rec_ip_${day}_${hashValue(ip || "unknown")}`;
  const globalKey = `rec_global_${day}`;

  const [ipUsed, globalUsed] = await Promise.all([
    getCounter(ipKey),
    getCounter(globalKey),
  ]);

  if (globalUsed >= DAILY_RECOMMEND_GLOBAL_LIMIT) {
    return { allowed: false, reason: "global_limit" };
  }
  if (ipUsed >= DAILY_RECOMMEND_IP_LIMIT) {
    return { allowed: false, reason: "ip_limit" };
  }

  await Promise.all([incrementCounter(ipKey), incrementCounter(globalKey)]);
  return { allowed: true };
}
