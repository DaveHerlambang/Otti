import { NextRequest, NextResponse } from "next/server";
import { generateDiscoveryWithGemini } from "@/lib/gemini";
import { AiTimeoutError } from "@/lib/ai-call";
import { getClientIp } from "@/lib/ip";
import { logRequest } from "@/lib/request-log";
import { DiscoverRequestSchema, type CompareResponse } from "@/lib/schema";
import {
  buildCacheKey,
  checkAndConsumeQuota,
  getCachedComparison,
  getQuotaStatus,
  refundIpQuota,
  setCachedComparison,
} from "@/lib/storage";

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const ip = getClientIp(req);
  let quotaConsumed = false;
  let consumedIpKey: string | undefined;
  let activeVipCode: string | null = null;

  try {
    const rawBody = await req.json();
    const parsed = DiscoverRequestSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            "Ceritain dulu barang atau layanan apa yang lagi kamu cari ya (minimal 3 karakter).",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const vipCode = req.headers.get("x-vip-code") ?? data.vipCode ?? null;
    activeVipCode = vipCode;

    // 1. Check 7-day Cache BEFORE consuming quota!
    const cacheKey = buildCacheKey({
      mode: "discover",
      pastedText: data.query,
      customPriority: data.customPriority,
      maxBudget: data.maxBudget,
    });

    const cachedDataset = await getCachedComparison(cacheKey);
    if (cachedDataset) {
      logRequest({
        route: "discover",
        status: 200,
        ms: Date.now() - startedAt,
        source: "cache",
        cacheHit: true,
        dataset: cachedDataset,
      });
      const quota = await getQuotaStatus(ip, vipCode);
      const response: CompareResponse = {
        dataset: cachedDataset,
        meta: {
          source: "cache",
          cached: true,
          grounded: (cachedDataset.sources?.length ?? 0) > 0,
          latencyMs: Date.now() - startedAt,
          quota,
        },
      };
      return NextResponse.json(response);
    }

    // 2. Enforce Per-IP + Global Daily Cap unless VIP Pass
    const gate = await checkAndConsumeQuota(ip, vipCode);
    if (!gate.allowed) {
      const msg =
        gate.reason === "global_limit"
          ? "Kuota harian global hari ini udah penuh biar server tetep aman. Coba lagi besok atau pakai VIP Pass ya!"
          : "Kuota free check kamu (2×/hari) udah habis nih. Coba preset gratis di menu Bandingin atau masukkan VIP / Recruiter Pass!";
      return NextResponse.json(
        {
          error: msg,
          reason: gate.reason,
          quota: gate.status,
        },
        { status: 429 }
      );
    }

    quotaConsumed = true;
    consumedIpKey = gate.ipCounterKey;

    // 3. Run Gemini + Live Google Search Discovery
    const generated = await generateDiscoveryWithGemini(data);

    logRequest({
      route: "discover",
      status: 200,
      ms: Date.now() - startedAt,
      source: generated.source,
      cacheHit: false,
      dataset: generated.dataset,
    });
    if (generated.source === "gemini") {
      await setCachedComparison(cacheKey, generated.dataset);
    }

    const response: CompareResponse = {
      dataset: generated.dataset,
      meta: {
        source: generated.source,
        cached: false,
        grounded: generated.grounded,
        latencyMs: Date.now() - startedAt,
        model: generated.model,
        quota: gate.status,
      },
    };
    return NextResponse.json(response);
  } catch (err) {
    const refund = quotaConsumed
      ? await refundIpQuota(consumedIpKey, ip, activeVipCode)
      : undefined;
    const timedOut = err instanceof AiTimeoutError;
    logRequest({
      route: "discover",
      status: timedOut ? 504 : 500,
      ms: Date.now() - startedAt,
      error: err,
    });
    const quotaNote =
      refund && !refund.charged ? " (kuota kamu gak terpotong)" : "";
    return NextResponse.json(
      {
        error: `${
          timedOut
            ? "Otti kelamaan nyariin rekomendasinya, jadi distop dulu"
            : "Lagi ada gangguan pas nyariin rekomendasinya"
        }${quotaNote}. Coba ulang sebentar lagi ya.`,
        ...(refund ? { quota: refund.status } : {}),
      },
      { status: timedOut ? 504 : 500 }
    );
  }
}
