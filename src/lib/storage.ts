import crypto from "crypto";
import { FieldValue, Firestore } from "@google-cloud/firestore";
import { io } from "next/cache";
import { getVercelWifAuthClient } from "./gcp-auth";
import type { ComparisonDataset, QuotaStatus, ShareVotes } from "./schema";
import {
  buildShareDocument,
  readShareDocument,
  type ShareCard,
  type SharedCard,
} from "./share-card";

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
// Per IP per day. Bounds how much of the global quota one visitor can burn through
// deliberately failing requests.
const DAILY_REFUND_IP_LIMIT = 2;
const DAILY_VIP_FAILED_ATTEMPT_LIMIT = 10;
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
        ignoreUndefinedProperties: true,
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
        ignoreUndefinedProperties: true,
      });
    } else if (process.env.ENABLE_LOCAL_FIRESTORE === "true") {
      firestoreClient = new Firestore({
        projectId,
        databaseId,
        preferRest: true,
        ignoreUndefinedProperties: true,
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

// In-memory store for local dev / zero-config startup (globalThis persists across HMR)
const globalStore = globalThis as typeof globalThis & {
  __ottiMemoryCache?: Map<string, { dataset: ComparisonDataset; expiresAt: number }>;
  __ottiMemoryCounters?: Map<string, number>;
  __ottiShares?: Map<string, Record<string, unknown>>;
  __ottiShareVotes?: Map<string, { counts: number[]; voters: Map<string, number> }>;
};

const memoryCache =
  globalStore.__ottiMemoryCache ??
  (globalStore.__ottiMemoryCache = new Map<
    string,
    { dataset: ComparisonDataset; expiresAt: number }
  >());
const memoryCounters =
  globalStore.__ottiMemoryCounters ??
  (globalStore.__ottiMemoryCounters = new Map<string, number>());
const memoryShares = (globalStore.__ottiShares ??= new Map());
const memoryShareVotes = (globalStore.__ottiShareVotes ??= new Map());

const SHARE_ID_RE = /^[a-zA-Z0-9_-]{6,16}$/;
// Counted separately per action, none of them call the AI
const DAILY_SHARE_IP_LIMIT = 20;
const DAILY_SHARE_GLOBAL_LIMIT = 200;
export type ShareAction = "share" | "png" | "vote";

function getTodayKey(): string {
  // WIB (UTC+7) daily reset
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return now.toISOString().slice(0, 10);
}

function hashValue(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex").slice(0, 24);
}

function isValidVipCode(code?: string | null): boolean {
  if (!code) return false;
  const normalized = code.trim().toUpperCase();
  if (!normalized) return false;
  const allowed = (process.env.VIP_CODES ?? "")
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
  // Bump whenever the shape or meaning of a cached dataset changes.
  // v4: costs mean a 12-month total, and prices carry their own proof.
  return "cmp_v5_" + hashValue(normalized);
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
      await ref.set(
        {
          count: FieldValue.increment(1),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      const snap = await ref.get();
      return Number(snap.data()?.count ?? 1);
    } catch (err) {
      console.warn("[Otti] Firestore counter increment error:", err);
    }
  }

  const next = (memoryCounters.get(docId) ?? 0) + 1;
  memoryCounters.set(docId, next);
  return next;
}

/**
 * Gives back 1 slot on `ipCounterKey`, at most DAILY_REFUND_IP_LIMIT times per key.
 * Both counters change together so parallel failures cannot exceed the cap.
 */
async function refundCounter(ipCounterKey: string): Promise<boolean> {
  const refundKey = `refund_${ipCounterKey}`;
  const db = getFirestore();
  if (db) {
    try {
      const limits = db.collection("rate_limits");
      const ipRef = limits.doc(ipCounterKey);
      const refundRef = limits.doc(refundKey);
      return await db.runTransaction(async (tx) => {
        const [ipSnap, refundSnap] = await tx.getAll(ipRef, refundRef);
        const used = Number(ipSnap.data()?.count ?? 0);
        const refunded = Number(refundSnap.data()?.count ?? 0);
        if (used <= 0 || refunded >= DAILY_REFUND_IP_LIMIT) return false;

        const updatedAt = new Date().toISOString();
        tx.set(ipRef, { count: used - 1, updatedAt }, { merge: true });
        tx.set(refundRef, { count: refunded + 1, updatedAt }, { merge: true });
        return true;
      });
    } catch (err) {
      console.warn("[Otti] Firestore quota refund error:", err);
      return false;
    }
  }

  const used = memoryCounters.get(ipCounterKey) ?? 0;
  const refunded = memoryCounters.get(refundKey) ?? 0;
  if (used <= 0 || refunded >= DAILY_REFUND_IP_LIMIT) return false;
  memoryCounters.set(ipCounterKey, used - 1);
  memoryCounters.set(refundKey, refunded + 1);
  return true;
}

/**
 * Checks a VIP code while limiting guesses: after too many wrong codes in a day the
 * IP is locked, and even a correct code is refused so the lock reveals nothing.
 */
export async function checkVipCode(
  ip: string,
  code?: string | null
): Promise<"valid" | "invalid" | "locked"> {
  if (!code?.trim()) return "invalid";

  const failKey = `vip_fail_${getTodayKey()}_${hashValue(ip || "unknown")}`;
  if ((await getCounter(failKey)) >= DAILY_VIP_FAILED_ATTEMPT_LIMIT) {
    return "locked";
  }
  if (isValidVipCode(code)) return "valid";

  await incrementCounter(failKey);
  return "invalid";
}

export async function getQuotaStatus(
  ip: string,
  vipCode?: string | null
): Promise<QuotaStatus> {
  const isVip = (await checkVipCode(ip, vipCode)) === "valid";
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
): Promise<{
  allowed: boolean;
  reason?: "ip_limit" | "global_limit";
  status: QuotaStatus;
  ipCounterKey?: string;
}> {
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
    ipCounterKey: ipKey,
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

/**
 * Refunds 1 per-IP compare quota slot when AI generation fails before returning
 * usable results. Leaves the global daily counter untouched to preserve cost guardrails.
 * `ipCounterKey` is the exact WIB-dated key captured at consumption time, and is
 * absent for VIP users because they are never charged.
 */
export async function refundIpQuota(
  ipCounterKey: string | undefined,
  ip: string,
  vipCode?: string | null
): Promise<{ charged: boolean; status: QuotaStatus }> {
  const charged = ipCounterKey ? !(await refundCounter(ipCounterKey)) : false;
  return { charged, status: await getQuotaStatus(ip, vipCode) };
}

export async function checkAndConsumeRecommendQuota(
  ip: string,
  vipCode?: string | null
): Promise<{
  allowed: boolean;
  reason?: "ip_limit" | "global_limit";
}> {
  if ((await checkVipCode(ip, vipCode)) === "valid") {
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

export async function checkAndConsumeShareQuota(
  action: ShareAction,
  ip: string,
  vipCode?: string | null
): Promise<{
  allowed: boolean;
  reason?: "ip_limit" | "global_limit";
}> {
  if ((await checkVipCode(ip, vipCode)) === "valid") {
    return { allowed: true };
  }

  const day = getTodayKey();
  const ipKey = `${action}_ip_${day}_${hashValue(ip || "unknown")}`;
  const globalKey = `${action}_global_${day}`;

  const [ipUsed, globalUsed] = await Promise.all([
    getCounter(ipKey),
    getCounter(globalKey),
  ]);

  if (globalUsed >= DAILY_SHARE_GLOBAL_LIMIT) {
    return { allowed: false, reason: "global_limit" };
  }
  if (ipUsed >= DAILY_SHARE_IP_LIMIT) {
    return { allowed: false, reason: "ip_limit" };
  }

  await Promise.all([incrementCounter(ipKey), incrementCounter(globalKey)]);
  return { allowed: true };
}

function generateShareId(): string {
  return crypto.randomBytes(6).toString("base64url").slice(0, 8);
}

/** Stores a share link's inputs under `share_<id>`. Never holds a comparison result. */
export async function createShare(card: ShareCard): Promise<string> {
  const id = generateShareId();
  const document = buildShareDocument(id, card, Date.now());

  const db = getFirestore();
  if (db) {
    await db.collection("comparisons").doc(`share_${id}`).set(document);
  } else {
    memoryShares.set(id, document);
  }
  return id;
}

export async function getShare(id: string): Promise<SharedCard | null> {
  if (!SHARE_ID_RE.test(id)) return null;

  // Whether a link has expired depends on request time, so never prerender it
  await io();
  const db = getFirestore();
  if (!db) return readShareDocument(id, memoryShares.get(id), Date.now());

  try {
    const snap = await db.collection("comparisons").doc(`share_${id}`).get();
    return readShareDocument(id, snap.data(), Date.now());
  } catch (err) {
    console.warn("[Otti] Firestore share read error:", err);
    return null;
  }
}

function shareVoteRefs(db: Firestore, shareId: string, deviceId: string) {
  const totalRef = db.collection("share_votes").doc(shareId);
  return {
    totalRef,
    voterRef: totalRef.collection("voters").doc(hashValue(deviceId)),
  };
}

function toVoteCounts(raw: unknown, optionCount: number): number[] {
  const counts = (raw ?? {}) as Record<string, unknown>;
  return Array.from({ length: optionCount }, (_, i) => Number(counts[i] ?? 0));
}

export async function getShareVotes(
  shareId: string,
  deviceId: string | undefined,
  optionCount: number
): Promise<ShareVotes> {
  const notVoted: ShareVotes = { choice: null, counts: null };
  if (!deviceId) return notVoted;

  const db = getFirestore();
  if (db) {
    const { totalRef, voterRef } = shareVoteRefs(db, shareId, deviceId);
    const [total, voter] = await db.getAll(totalRef, voterRef);
    if (!voter.exists) return notVoted;
    return {
      choice: Number(voter.data()?.choice),
      counts: toVoteCounts(total.data()?.counts, optionCount),
    };
  }

  const votes = memoryShareVotes.get(shareId);
  const choice = votes?.voters.get(hashValue(deviceId));
  if (!votes || choice === undefined) return notVoted;
  return { choice, counts: [...votes.counts] };
}

/** Records one vote per device. A second vote changes nothing and returns the first. */
export async function castShareVote(
  shareId: string,
  deviceId: string,
  choice: number,
  optionCount: number
): Promise<ShareVotes> {
  const db = getFirestore();
  if (db) {
    const { totalRef, voterRef } = shareVoteRefs(db, shareId, deviceId);
    await db.runTransaction(async (tx) => {
      const voter = await tx.get(voterRef);
      if (voter.exists) return;
      const updatedAt = new Date().toISOString();
      tx.set(voterRef, { choice, updatedAt });
      tx.set(
        totalRef,
        { counts: { [choice]: FieldValue.increment(1) }, updatedAt },
        { merge: true }
      );
    });
  } else {
    const votes = memoryShareVotes.get(shareId) ?? {
      counts: Array<number>(optionCount).fill(0),
      voters: new Map<string, number>(),
    };
    memoryShareVotes.set(shareId, votes);
    const voter = hashValue(deviceId);
    if (!votes.voters.has(voter)) {
      votes.voters.set(voter, choice);
      votes.counts[choice] += 1;
    }
  }
  return getShareVotes(shareId, deviceId, optionCount);
}
