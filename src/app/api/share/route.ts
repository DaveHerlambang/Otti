import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getClientIp } from "@/lib/ip";
import { ComparisonDatasetSchema } from "@/lib/schema";
import {
  checkAndConsumeShareQuota,
  createSharedComparison,
} from "@/lib/storage";

const ShareRequestSchema = z.object({
  dataset: ComparisonDatasetSchema,
  vipCode: z.string().max(40).optional(),
});

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);

  try {
    const rawBody = await req.json();
    const parsed = ShareRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Data perbandingan tidak valid untuk dibagikan." },
        { status: 400 }
      );
    }

    const vipCode =
      req.headers.get("x-vip-code") ?? parsed.data.vipCode ?? null;
    const gate = await checkAndConsumeShareQuota(ip, vipCode);
    if (!gate.allowed) {
      return NextResponse.json(
        {
          error:
            "Batas buat link share hari ini udah penuh. Coba lagi besok ya!",
        },
        { status: 429 }
      );
    }

    const record = await createSharedComparison(parsed.data.dataset);
    return NextResponse.json({
      id: record.id,
      url: `/c/${record.id}`,
      createdAt: record.createdAt,
    });
  } catch (err) {
    console.error("[Otti] /api/share error:", err);
    return NextResponse.json(
      { error: "Gagal bikin link share permanen. Coba klik lagi ya." },
      { status: 500 }
    );
  }
}
