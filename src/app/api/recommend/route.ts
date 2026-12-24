import { NextRequest, NextResponse } from "next/server";
import { generateRecommendationWithGemini } from "@/lib/gemini";
import { AiTimeoutError } from "@/lib/ai-call";
import { getClientIp } from "@/lib/ip";
import { logRequest } from "@/lib/request-log";
import {
  RecommendRequestSchema,
  type RecommendResponse,
} from "@/lib/schema";
import { checkAndConsumeRecommendQuota } from "@/lib/storage";

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const ip = getClientIp(req);

  try {
    const rawBody = await req.json();
    const parsed = RecommendRequestSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Data perbandingan tidak valid untuk dicek rekomendasinya.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const { dataset, customPriority, maxBudget } = parsed.data;
    const priorityText = customPriority?.trim() ?? "";
    const budgetText = maxBudget?.trim() ?? "";

    if (priorityText.length < 3 && budgetText.length < 2) {
      return NextResponse.json(
        {
          error:
            "Isi minimal salah satu dulu ya: priority kamu atau batas budget maksimal.",
        },
        { status: 400 }
      );
    }

    const vipCode =
      req.headers.get("x-vip-code") ?? parsed.data.vipCode ?? null;
    const gate = await checkAndConsumeRecommendQuota(ip, vipCode);
    if (!gate.allowed) {
      const msg =
        gate.reason === "global_limit"
          ? "Batas cek rekomendasi global hari ini udah penuh. Coba lagi besok atau pakai VIP Pass ya!"
          : "Batas cek rekomendasi personal hari ini (10×/hari) udah terpakai. Pakai chip preset gratis atau aktifkan VIP Pass ya!";
      return NextResponse.json({ error: msg }, { status: 429 });
    }

    const result = await generateRecommendationWithGemini({
      dataset,
      customPriority: priorityText || undefined,
      maxBudget: budgetText || undefined,
    });

    logRequest({
      route: "recommend",
      status: 200,
      ms: Date.now() - startedAt,
      source: result.source,
    });
    const response: RecommendResponse = {
      recommendation: result.recommendation,
      meta: {
        source: result.source,
        latencyMs: Date.now() - startedAt,
        model: result.model,
      },
    };
    return NextResponse.json(response);
  } catch (err) {
    const timedOut = err instanceof AiTimeoutError;
    logRequest({
      route: "recommend",
      status: timedOut ? 504 : 500,
      ms: Date.now() - startedAt,
      error: err,
    });
    return NextResponse.json(
      {
        error: timedOut
          ? "Otti kelamaan nyusun rekomendasinya, jadi distop dulu. Coba klik lagi sebentar ya."
          : "Gagal nyusun rekomendasi personal. Coba klik lagi sebentar ya.",
      },
      { status: timedOut ? 504 : 500 }
    );
  }
}
