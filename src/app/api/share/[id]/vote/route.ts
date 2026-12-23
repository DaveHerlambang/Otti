import { NextRequest, NextResponse } from "next/server";
import { getClientIp } from "@/lib/ip";
import { ShareVoteRequestSchema } from "@/lib/schema";
import {
  castShareVote,
  checkAndConsumeShareQuota,
  getShare,
  getShareVotes,
} from "@/lib/storage";

const DEVICE_COOKIE = "otti_device";
const UUID_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function getDeviceId(req: NextRequest): string | undefined {
  const value = req.cookies.get(DEVICE_COOKIE)?.value;
  return value && UUID_RE.test(value) ? value : undefined;
}

async function getPollOptionCount(id: string): Promise<number> {
  const share = await getShare(id);
  return share?.kind === "compare" ? share.names.length : 0;
}

function notFound() {
  return NextResponse.json({ error: "Polling ini gak ketemu." }, { status: 404 });
}

function failed(err: unknown) {
  console.error("[Otti] /api/share/[id]/vote error:", err);
  return NextResponse.json(
    { error: "Pollingnya lagi gangguan. Coba lagi sebentar ya." },
    { status: 500 }
  );
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const optionCount = await getPollOptionCount(id);
    if (!optionCount) return notFound();
    return NextResponse.json(
      await getShareVotes(id, getDeviceId(req), optionCount)
    );
  } catch (err) {
    return failed(err);
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const optionCount = await getPollOptionCount(id);
    if (!optionCount) return notFound();

    const body: unknown = await req.json().catch(() => null);
    const parsed = ShareVoteRequestSchema.safeParse(body);
    if (!parsed.success || parsed.data.choice >= optionCount) {
      return NextResponse.json({ error: "Pilihannya gak valid." }, { status: 400 });
    }

    const existingDeviceId = getDeviceId(req);
    const existing = await getShareVotes(id, existingDeviceId, optionCount);
    if (existing.choice !== null) return NextResponse.json(existing);

    const gate = await checkAndConsumeShareQuota("vote", getClientIp(req));
    if (!gate.allowed) {
      return NextResponse.json(
        { error: "Batas voting hari ini udah penuh. Coba lagi besok ya!" },
        { status: 429 }
      );
    }

    const deviceId = existingDeviceId ?? crypto.randomUUID();
    const response = NextResponse.json(
      await castShareVote(id, deviceId, parsed.data.choice, optionCount)
    );
    response.cookies.set(DEVICE_COOKIE, deviceId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/api/share",
      maxAge: 180 * 24 * 60 * 60,
    });
    return response;
  } catch (err) {
    return failed(err);
  }
}
