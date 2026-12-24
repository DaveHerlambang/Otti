import { NextRequest, NextResponse } from "next/server";
import { generateSingleContenderWithGemini } from "@/lib/gemini";
import { AiTimeoutError } from "@/lib/ai-call";
import { getClientIp } from "@/lib/ip";
import { resolveItemInput } from "@/lib/link-resolver";
import { logRequest } from "@/lib/request-log";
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

    logRequest({
      route: "add",
      status: 200,
      ms: Date.now() - startedAt,
      source: result.source,
      dataset: result.dataset,
      usage: result.usage,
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
    const timedOut = err instanceof AiTimeoutError;
    logRequest({
      route: "add",
      status: timedOut ? 504 : 500,
      ms: Date.now() - startedAt,
      error: err,
    });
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
