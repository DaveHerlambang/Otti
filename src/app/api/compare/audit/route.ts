import { NextRequest, NextResponse } from "next/server";
import { retryAuditWithGemini } from "@/lib/gemini";
import { getClientIp } from "@/lib/ip";
import { AuditRequestSchema } from "@/lib/schema";
import { checkAndConsumeRecommendQuota } from "@/lib/storage";

export const maxDuration = 120;

/**
 * Repeats only the audit stage. The dataset comes from the browser, so the result must
 * never be written to the cache that other visitors read.
 */
export async function POST(req: NextRequest) {
  try {
    const body: unknown = await req.json().catch(() => null);
    const parsed = AuditRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Data perbandingannya gak lengkap buat diaudit ulang." },
        { status: 400 }
      );
    }

    const vipCode = req.headers.get("x-vip-code") ?? parsed.data.vipCode ?? null;
    const gate = await checkAndConsumeRecommendQuota(getClientIp(req), vipCode);
    if (!gate.allowed) {
      return NextResponse.json(
        {
          error:
            gate.reason === "global_limit"
              ? "Kuota audit ulang global lagi penuh. Coba besok atau pakai VIP Pass ya."
              : "Jatah audit ulang/rekomendasi hari ini udah habis. Pakai VIP Pass atau coba besok ya!",
        },
        { status: 429 }
      );
    }

    return NextResponse.json({ dataset: await retryAuditWithGemini(parsed.data) });
  } catch (err) {
    console.error("[Otti] /api/compare/audit error:", err);
    return NextResponse.json(
      { error: "Auditnya masih gagal. Coba lagi beberapa saat lagi ya." },
      { status: 502 }
    );
  }
}
