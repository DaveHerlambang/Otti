import { NextRequest, NextResponse } from "next/server";
import {
  generateComparisonTwoPassWithGemini,
  generateRecommendationWithGemini,
} from "@/lib/gemini";
import { AiTimeoutError } from "@/lib/ai-call";
import { hashImageBase64 } from "@/lib/image-hash";
import { getClientIp } from "@/lib/ip";
import { resolveItemInput, resolvePastedText } from "@/lib/link-resolver";
import { PRESET_DATASETS } from "@/lib/presets";
import { logRequest } from "@/lib/request-log";
import { CompareRequestSchema, type CompareResponse } from "@/lib/schema";
import {
  buildCacheKey,
  checkAndConsumeQuota,
  checkAndConsumeRecommendQuota,
  getCachedComparison,
  getQuotaStatus,
  refundIpQuota,
  setCachedComparison,
} from "@/lib/storage";

export const maxDuration = 120;

const encoder = new TextEncoder();

function formatSseEvent(event: string, payload: unknown): Uint8Array {
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
}

function createSseResponse(
  handler: (send: (event: string, payload: unknown) => void) => Promise<void>
): Response {
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (event: string, payload: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(formatSseEvent(event, payload));
        } catch {
          closed = true;
        }
      };

      try {
        await handler(send);
      } catch (err) {
        logRequest({ route: "stream", status: 500, ms: 0, error: err });
        send("error", {
          status: 500,
          error:
            "Lagi ada gangguan pas baca produknya. Coba ulang sebentar lagi atau tes pakai preset dulu ya.",
        });
      } finally {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // already closed
          }
        }
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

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
    if (data.presetKey && PRESET_DATASETS[data.presetKey]) {
      const presetDataset = PRESET_DATASETS[data.presetKey];
      const quota = await getQuotaStatus(ip, vipCode);

      return createSseResponse(async (send) => {
        if (hasCustomPreference) {
          const recGate = await checkAndConsumeRecommendQuota(ip, vipCode);
          if (recGate.allowed) {
            send("facts_ready", {
              dataset: presetDataset,
              meta: {
                source: "preset",
                cached: true,
                grounded: true,
                latencyMs: Date.now() - startedAt,
                quota,
              },
            } satisfies CompareResponse);
            send("stage", {
              stage: "auditing",
              label: "Menyesuaikan skor dengan prioritas & budget kamu...",
            });
            try {
              const recResult = await generateRecommendationWithGemini({
                dataset: presetDataset,
                customPriority: data.customPriority,
                maxBudget: data.maxBudget,
              });
              send("audit_ready", {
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
              } satisfies CompareResponse);
              return;
            } catch (recErr) {
              logRequest({
                route: "stream",
                status: 200,
                ms: Date.now() - startedAt,
                source: "preset",
                error: recErr,
              });
            }
          }
        }

        send("audit_ready", {
          dataset: presetDataset,
          meta: {
            source: "preset",
            cached: true,
            grounded: true,
            latencyMs: Date.now() - startedAt,
            quota,
          },
        } satisfies CompareResponse);
      });
    }

    // 2. Validate minimum input per mode + resolve readable product URLs BEFORE quota/AI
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
              "Link pendek Shopee / TikTok Shop (seperti id.shp.ee atau vt.tiktok.com) gak memuat nama produk di URL-nya dan halamannya dikunci login, jadi Otti gak bisa baca otomatis (kuota kamu gak terpotong). Ketik nama produknya langsung atau pakai tab Upload Screenshot ya!",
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

    // 3. Check Firestore / Memory Cache BEFORE consuming quota!
    const imageHashes = (normalizedData.images ?? []).map((img) =>
      hashImageBase64(img.base64)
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
      logRequest({
        route: "stream",
        status: 200,
        ms: Date.now() - startedAt,
        source: "cache",
        cacheHit: true,
        dataset: cachedDataset,
      });
      return createSseResponse(async (send) => {
        send("audit_ready", {
          dataset: cachedDataset,
          meta: {
            source: "cache",
            cached: true,
            grounded: process.env.ENABLE_SEARCH_GROUNDING === "true",
            latencyMs: Date.now() - startedAt,
            quota,
          },
        } satisfies CompareResponse);
      });
    }

    // 4. Enforce Per-IP + Global Daily Cap unless VIP Pass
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

    // 5. Stream Two-Pass Agentic Compare (Pass 1 Researcher -> Pass 2 Cynical Auditor)
    return createSseResponse(async (send) => {
      let factsDelivered = false;

      try {
        send("stage", {
          stage: "researching",
          label:
            normalizedData.openUrls?.length
              ? "Tahap 1/2 · Otti lagi baca halaman link & cek harga pasar Indo..."
              : "Tahap 1/2 · Otti lagi riset harga real & keluhan 3–6 bulan...",
        });

        const generated = await generateComparisonTwoPassWithGemini(
          normalizedData,
          {
            onFactsReady: (pass1Dataset, info) => {
              factsDelivered = true;
              send("facts_ready", {
                dataset: pass1Dataset,
                meta: {
                  source: info.model === "local-demo" ? "demo-fallback" : "gemini",
                  cached: false,
                  grounded: info.grounded,
                  latencyMs: Date.now() - startedAt,
                  model: info.model,
                  quota: gate.status,
                },
              } satisfies CompareResponse);
              send("stage", {
                stage: "auditing",
                label:
                  "Tahap 2/2 · Otti lagi bedah klaim iklan & cek jebakannya...",
              });
            },
          }
        );

        logRequest({
          route: "stream",
          status: 200,
          ms: Date.now() - startedAt,
          source: generated.source,
          cacheHit: false,
          researchMs: generated.pass1Ms,
          auditMs: generated.pass2Ms,
          dataset: generated.dataset,
        });

        // Shared by every visitor for 7 days, so never store an unfinished audit
        if (
          generated.source === "gemini" &&
          generated.dataset.auditStatus === "done"
        ) {
          await setCachedComparison(cacheKey, generated.dataset);
        }

        send("audit_ready", {
          dataset: generated.dataset,
          meta: {
            source: generated.source,
            cached: false,
            grounded: generated.grounded,
            latencyMs: Date.now() - startedAt,
            model: generated.model,
            quota: gate.status,
          },
        } satisfies CompareResponse);
      } catch (err) {
        const refund = factsDelivered
          ? { charged: true, status: gate.status }
          : await refundIpQuota(gate.ipCounterKey, ip, vipCode);
        const timedOut = err instanceof AiTimeoutError;
        logRequest({
          route: "stream",
          status: timedOut ? 504 : 500,
          ms: Date.now() - startedAt,
          cacheHit: false,
          error: err,
        });
        const quotaNote = refund.charged ? "" : " (kuota kamu gak terpotong)";
        send("error", {
          status: timedOut ? 504 : 500,
          error: timedOut
            ? `Otti kelamaan nyari datanya, jadi distop dulu${quotaNote}. Coba ulang sebentar lagi ya.`
            : `Lagi ada gangguan pas baca produknya${quotaNote}. Coba ulang sebentar lagi atau pastiin minimal ada 2 produk ya.`,
          quota: refund.status,
        });
      }
    });
  } catch (err) {
    logRequest({ route: "stream", status: 500, ms: Date.now() - startedAt, error: err });
    return NextResponse.json(
      {
        error:
          "Lagi ada gangguan pas baca produknya. Coba ulang sebentar lagi atau tes pakai preset dulu ya.",
      },
      { status: 500 }
    );
  }
}
