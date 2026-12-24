import { NextRequest, NextResponse } from "next/server";
import { generateFollowUpAnswerWithGemini } from "@/lib/gemini";
import { AiTimeoutError } from "@/lib/ai-call";
import { getClientIp } from "@/lib/ip";
import { logRequest } from "@/lib/request-log";
import {
  AskFollowUpRequestSchema,
  type AskFollowUpResponse,
} from "@/lib/schema";
import { checkAndConsumeRecommendQuota } from "@/lib/storage";

export const maxDuration = 120;

const MAX_FOLLOWUP_TURNS = 3;

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const ip = getClientIp(req);

  try {
    const rawBody = await req.json();
    const parsed = AskFollowUpRequestSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Tulis pertanyaan lanjutan minimal 3 karakter dulu ya.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const { dataset, question, history = [] } = parsed.data;
    const priorUserTurns = history.filter((t) => t.role === "user").length;
    if (priorUserTurns >= MAX_FOLLOWUP_TURNS) {
      return NextResponse.json(
        {
          error:
            "Batas 3 pertanyaan lanjutan buat perbandingan ini udah tercapai ya. Mulai cek baru kalau mau bedah barang lain!",
        },
        { status: 400 }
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
              ? "Kuota tanya lanjutan global lagi penuh. Coba besok atau pakai VIP Pass ya."
              : "Jatah tanya lanjutan hari ini udah habis. Pakai VIP Pass atau coba besok ya!",
        },
        { status: 429 }
      );
    }

    const result = await generateFollowUpAnswerWithGemini({
      dataset,
      question: question.trim(),
      history,
    });

    logRequest({
      route: "ask",
      status: 200,
      ms: Date.now() - startedAt,
      source: result.source,
    });
    const response: AskFollowUpResponse = {
      answer: result.answer,
      suggestedPickId: result.suggestedPickId,
      remainingTurns: Math.max(0, MAX_FOLLOWUP_TURNS - (priorUserTurns + 1)),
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
      route: "ask",
      status: timedOut ? 504 : 500,
      ms: Date.now() - startedAt,
      error: err,
    });
    return NextResponse.json(
      {
        error: timedOut
          ? "Otti kelamaan mikirin jawabannya, jadi distop dulu. Coba kirim ulang ya."
          : "Otti lagi sedikit blank pas jawab pertanyaan tadi. Coba kirim ulang ya.",
      },
      { status: timedOut ? 504 : 500 }
    );
  }
}
