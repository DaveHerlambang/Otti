import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  generateComparisonWithGemini,
  generateRecommendationWithGemini,
} from "@/lib/gemini";
import { getClientIp } from "@/lib/ip";
import { resolveItemInput, resolvePastedText } from "@/lib/link-resolver";
import { PRESET_DATASETS } from "@/lib/presets";
import { CompareRequestSchema, type CompareResponse } from "@/lib/schema";
import {
  buildCacheKey,
  checkAndConsumeQuota,
  checkAndConsumeRecommendQuota,
  getCachedComparison,
  getQuotaStatus,
  setCachedComparison,
} from "@/lib/storage";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const ip = getClientIp(req);

  try {
    const rawBody = await req.json();
    const parsed = CompareRequestSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Data input belum lengkap. Pastikan minimal ada 2 barang ya.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const vipCode = req.headers.get("x-vip-code") ?? data.vipCode ?? null;

    const hasCustomPreference = Boolean(
      data.customPriority?.trim() || data.maxBudget?.trim()
    );

    // 1. Pre-cached viral presets: ALWAYS FREE, 0 compare quota!
    // If user also filled customPriority / maxBudget, attach a lightweight personal verdict.
    if (data.presetKey && PRESET_DATASETS[data.presetKey]) {
      const presetDataset = PRESET_DATASETS[data.presetKey];
      const quota = await getQuotaStatus(ip, vipCode);

      if (hasCustomPreference) {
        const recGate = await checkAndConsumeRecommendQuota(ip, vipCode);
        if (recGate.allowed) {
          try {
            const recResult = await generateRecommendationWithGemini({
              dataset: presetDataset,
              customPriority: data.customPriority,
              maxBudget: data.maxBudget,
            });
            const response: CompareResponse = {
              dataset: {
                ...presetDataset,
                recommendation: recResult.recommendation,
              },
              meta: {
                source: "preset",
                cached: true,
                grounded: true,
                latencyMs: Date.now() - startedAt,
                model: recResult.model,
                quota,
              },
            };
            return NextResponse.json(response);
          } catch (recErr) {
            console.warn(
              "[CekDulu] Preset recommendation failed, returning base preset:",
              recErr
            );
          }
        }
      }

      const response: CompareResponse = {
        dataset: presetDataset,
        meta: {
          source: "preset",
          cached: true,
          grounded: true,
          latencyMs: Date.now() - startedAt,
          quota,
        },
      };
      return NextResponse.json(response);
    }

    // Validate minimum input per mode + resolve readable product URLs BEFORE quota/AI
    const normalizedData = { ...data };

    if (data.mode === "name") {
      const filled = (data.items ?? []).map((s) => s.trim()).filter(Boolean);
      if (filled.length < 2) {
        return NextResponse.json(
          { error: "Masukin minimal 2 barang dulu ya biar bisa dibandingin." },
          { status: 400 }
        );
      }

      const resolvedItems = await Promise.all(filled.map(resolveItemInput));
      const unreadable = resolvedItems.filter((r) => r.unreadable);
      if (unreadable.length > 0) {
        return NextResponse.json(
          {
            code: "UNREADABLE_LINK",
            error:
              "Link pendek Shopee / TikTok Shop (seperti id.shp.ee atau vt.tiktok.com) gak memuat nama produk di URL-nya dan halamannya dikunci login, jadi Otti gak bisa baca otomatis (kuota kamu gak terpotong). Ketik nama produknya langsung atau pakai tab Upload Screenshot biar Otti bedah 100% akurat ya!",
          },
          { status: 422 }
        );
      }
      normalizedData.items = resolvedItems.map((r) => r.resolved);
      const openUrls = resolvedItems
        .map((r) => (r.isOpenUrl ? r.sourceUrl : undefined))
        .filter((u): u is string => Boolean(u))
        .slice(0, 4);
      if (openUrls.length > 0) {
        normalizedData.openUrls = openUrls;
      }
    } else if (data.mode === "paste") {
      if (!data.pastedText || data.pastedText.trim().length < 15) {
        return NextResponse.json(
          { error: "Teks deskripsinya masih terlalu singkat nih." },
          { status: 400 }
        );
      }

      const pastedResolved = await resolvePastedText(data.pastedText);
      if (pastedResolved.unreadableUrls.length > 0) {
        return NextResponse.json(
          {
            code: "UNREADABLE_LINK",
            error:
              "Link pendek Shopee / TikTok Shop (seperti id.shp.ee atau vt.tiktok.com) gak memuat nama produk di URL-nya dan halamannya dikunci login, jadi Otti gak bisa baca otomatis (kuota kamu gak terpotong). Paste judul/deskripsi produknya atau pakai tab Upload Screenshot ya!",
          },
          { status: 422 }
        );
      }
      normalizedData.pastedText = pastedResolved.resolvedText;
      if (pastedResolved.openUrls.length > 0) {
        normalizedData.openUrls = pastedResolved.openUrls;
      }
    } else if (data.mode === "photo") {
      if (!data.images || data.images.length < 1) {
        return NextResponse.json(
          { error: "Upload minimal 1–2 screenshot produk dulu ya." },
          { status: 400 }
        );
      }
    }

    // 2. Check Firestore / Memory Cache BEFORE consuming quota!
    const imageHashes = (normalizedData.images ?? []).map((img) =>
      crypto
        .createHash("sha256")
        .update(img.base64.slice(0, 2000))
        .digest("hex")
        .slice(0, 12)
    );
    const cacheKey = buildCacheKey({
      mode: normalizedData.mode,
      items: normalizedData.items,
      pastedText: normalizedData.pastedText,
      imageHashes,
      customPriority: normalizedData.customPriority,
      maxBudget: normalizedData.maxBudget,
    });

    const cachedDataset = await getCachedComparison(cacheKey);
    if (cachedDataset) {
      const quota = await getQuotaStatus(ip, vipCode);
      const response: CompareResponse = {
        dataset: cachedDataset,
        meta: {
          source: "cache",
          cached: true,
          grounded: process.env.ENABLE_SEARCH_GROUNDING === "true",
          latencyMs: Date.now() - startedAt,
          quota,
        },
      };
      return NextResponse.json(response);
    }

    // 3. Enforce Per-IP (2/day) + Global Daily Cap (30/day) unless VIP Pass
    const gate = await checkAndConsumeQuota(ip, vipCode);
    if (!gate.allowed) {
      const msg =
        gate.reason === "global_limit"
          ? "Kuota harian global hari ini udah penuh biar server tetep aman. Coba lagi besok atau pakai VIP Pass ya!"
          : "Kuota free check kamu (2×/hari) udah habis nih. Coba preset gratis atau masukkan VIP / Recruiter Pass!";
      return NextResponse.json(
        {
          error: msg,
          reason: gate.reason,
          quota: gate.status,
        },
        { status: 429 }
      );
    }

    // 4. Call Gemini API (or clean local demo fallback when GEMINI_API_KEY is unset)
    const generated = await generateComparisonWithGemini(normalizedData);

    // Cache live Gemini results for 7 days so repeat queries cost Rp 0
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
    console.error("[CekDulu] /api/compare error:", err);
    return NextResponse.json(
      {
        error:
          "Lagi ada gangguan pas baca produknya. Coba ulang sebentar lagi atau tes pakai preset dulu ya.",
      },
      { status: 500 }
    );
  }
}
