import { NextRequest, NextResponse } from "next/server";
import { getClientIp } from "@/lib/ip";
import { getQuotaStatus, isValidVipCode } from "@/lib/storage";

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const vipCode =
    req.headers.get("x-vip-code") ?? req.nextUrl.searchParams.get("vip");
  const status = await getQuotaStatus(ip, vipCode);
  return NextResponse.json({ quota: status });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { code?: string };
    const code = typeof body.code === "string" ? body.code.trim() : "";
    const valid = isValidVipCode(code);
    const ip = getClientIp(req);
    const status = await getQuotaStatus(ip, valid ? code : null);

    if (!valid) {
      return NextResponse.json(
        {
          valid: false,
          message: "Kodenya belum cocok nih. Coba cek lagi atau pakai BESTIE buat demo.",
          quota: status,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      valid: true,
      message: "Unlocked! Sekarang bebas compare sepuasnya ya.",
      quota: status,
    });
  } catch {
    return NextResponse.json(
      { valid: false, message: "Format request tidak valid." },
      { status: 400 }
    );
  }
}
