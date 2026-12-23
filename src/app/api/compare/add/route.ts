import { NextRequest, NextResponse } from "next/server";
import { generateSingleContenderWithGemini } from "@/lib/gemini";
import { AiTimeoutError } from "@/lib/ai-call";
import { getClientIp } from "@/lib/ip";
import { resolveItemInput } from "@/lib/link-resolver";
import {
  AddContenderRequestSchema,
  type AddContenderResponse,
} from "@/lib/schema";
import { checkAndConsumeRecommendQuota } from "@/lib/storage";

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const ip = getClientIp(req);

  try {
    const rawBody = await req.json();
    const parsed = AddContenderRequestSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Masukin nama produk atau link penantang baru dulu ya (minimal 2 karakter).",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const { dataset, candidate } = parsed.data;
    if (dataset.items.length >= 4) {
      return NextResponse.json(
        { error: "Maksimal 4 barang dalam satu perbandingan biar tetap enak dibaca." },
        { status: 400 }
      );
    }

    // Resolve URL BEFORE consuming quota
    const resolved = await resolveItemInput(candidate);
    if (resolved.unreadable) {
      return NextResponse.json(
        {
          code: "UNREADABLE_LINK",
          error:
            "Link pendek Shopee / TikTok Shop gak memuat nama produk dan dikunci login. Ketik nama produknya langsung ya (kuota kamu gak terpotong).",
        },
        { status: 422 }
      );
    }

    const vipCode =
      req.headers.get("x-vip-code") ?? parsed.data.vipCode ?? null;
    const gate = await checkAndConsumeRecommendQuota(ip, vipCode);
    if (!gate.allowed) {
      return NextResponse.json(
        {
          error:
            gate.reason === "global_limit"
              ? "Kuota tambah penantang harian lagi penuh. Coba lagi besok atau pakai VIP Pass ya."
              : "Jatah tambah penantang/rekomendasi hari ini udah mentok. Pakai VIP Pass atau lanjut besok ya!",
        },
        { status: 429 }
      );
    }

    const result = await generateSingleContenderWithGemini({
      dataset,
      candidate: resolved.resolved,
      openUrl: resolved.isOpenUrl ? resolved.sourceUrl : undefined,
    });

    const response: AddContenderResponse = {
      dataset: result.dataset,
      addedItemId: result.addedItemId,
      meta: {
        source: result.source,
        grounded: result.grounded,
        latencyMs: Date.now() - startedAt,
        model: result.model,
      },
    };

    return NextResponse.json(response);
  } catch (err) {
    console.error("[Otti] /api/compare/add error:", err);
    const timedOut = err instanceof AiTimeoutError;
    return NextResponse.json(
      {
        error: timedOut
          ? "Otti kelamaan nyari data barang ini, jadi distop dulu. Coba ulang sebentar lagi ya."
          : "Gagal nambahin penantang baru. Coba ulang sebentar lagi ya.",
      },
      { status: timedOut ? 504 : 500 }
    );
  }
}
