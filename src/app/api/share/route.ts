import { NextRequest, NextResponse } from "next/server";
import { getClientIp } from "@/lib/ip";
import { ShareRequestSchema } from "@/lib/schema";
import { toShareCard } from "@/lib/share-card";
import { checkAndConsumeShareQuota, createShare } from "@/lib/storage";

export async function POST(req: NextRequest) {
  try {
    const body: unknown = await req.json().catch(() => null);
    const parsed = ShareRequestSchema.safeParse(body);
    const card = parsed.success ? toShareCard(parsed.data) : null;
    if (!card) {
      return NextResponse.json(
        {
          error:
            "Isi dulu minimal 2 nama produk ya. Link web gak ikut disimpan, jadi pakai namanya.",
        },
        { status: 400 }
      );
    }

    const gate = await checkAndConsumeShareQuota(
      "share",
      getClientIp(req),
      req.headers.get("x-vip-code")
    );
    if (!gate.allowed) {
      return NextResponse.json(
        { error: "Batas buat link share hari ini udah penuh. Coba lagi besok ya!" },
        { status: 429 }
      );
    }

    const id = await createShare(card);
    return NextResponse.json({ url: `/c/${id}` });
  } catch (err) {
    console.error("[Otti] /api/share error:", err);
    return NextResponse.json(
      { error: "Gagal bikin link share. Coba klik lagi ya." },
      { status: 500 }
    );
  }
}
