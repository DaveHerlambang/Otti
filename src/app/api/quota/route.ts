import { NextRequest, NextResponse } from "next/server";
import { getClientIp } from "@/lib/ip";
import { checkVipCode, getQuotaStatus } from "@/lib/storage";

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
    const ip = getClientIp(req);
    const result = await checkVipCode(ip, code);
    const status = await getQuotaStatus(ip, result === "valid" ? code : null);

    if (result === "locked") {
      return NextResponse.json(
        {
          valid: false,
          message: "Udah kebanyakan salah kode hari ini. Coba lagi besok ya.",
          quota: status,
        },
        { status: 429 }
      );
    }

    if (result === "invalid") {
      return NextResponse.json(
        {
          valid: false,
          message: "Kodenya belum cocok nih. Coba cek lagi ya.",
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
