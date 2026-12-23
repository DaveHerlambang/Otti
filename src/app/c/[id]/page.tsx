import { Suspense } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftRight, ArrowRight, Calendar, Compass } from "lucide-react";
import { SharePoll } from "@/components/SharePoll";
import { ThemeToggle } from "@/components/ThemeToggle";
import { buildPrefillHash, describeShare } from "@/lib/share-card";
import { getShare } from "@/lib/storage";
import { getAdaptiveSwatch } from "@/lib/swatch";
import { APP_VERSION } from "@/lib/version";

const NAME_SWATCHES = ["#DCE7F5", "#F3DCE0", "#F3E4B8", "#DDEBE4"];
const NO_INDEX = { index: false, follow: false };

interface SharePageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({
  params,
}: SharePageProps): Promise<Metadata> {
  const { id } = await params;
  const share = await getShare(id);

  if (!share) {
    return {
      title: "Perbandingan tidak ditemukan · Otti",
      description:
        "Link perbandingan ini belum ada atau udah gak tersedia. Coba bandingin barangmu sendiri bareng Otti!",
      robots: NO_INDEX,
    };
  }

  const title = `${describeShare(share)} · Otti`;
  const description =
    share.kind === "discover"
      ? "Ada yang lagi nyari barang ini. Coba cariin versi kamu bareng Otti!"
      : "Kamu tim mana? Pilih jagoanmu, terus adu versi kamu bareng Otti!";

  return {
    title,
    description,
    robots: NO_INDEX,
    openGraph: {
      title,
      description,
      type: "article",
      siteName: "Otti",
      locale: "id_ID",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

async function SharedComparisonBody({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const share = await getShare(id);

  if (!share) {
    notFound();
  }

  const isDiscover = share.kind === "discover";
  const createdAt = Date.parse(share.createdAt);

  return (
    <div className="max-w-[720px] mx-auto space-y-5">
      <section className="pop-box p-4 sm:p-7 flex flex-col gap-5">
        <div className="space-y-2">
          <h1 className="text-[22px] sm:text-[30px] font-extrabold leading-[1.2] tracking-tight text-[#141B29]">
            {isDiscover
              ? "Ada yang lagi nyari barang ini"
              : "Ada yang lagi galau milih ini"}
          </h1>
          {Number.isFinite(createdAt) && (
            <p className="m-0 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#4C5667]">
              <Calendar className="w-3.5 h-3.5" />
              Dibagikan{" "}
              {new Intl.DateTimeFormat("id-ID", {
                day: "numeric",
                month: "short",
                year: "numeric",
                timeZone: "Asia/Jakarta",
              }).format(createdAt)}
            </p>
          )}
        </div>

        {isDiscover ? (
          <p className="m-0 rounded-[14px] border-[1.5px] border-[#141B29] bg-[#DCE7F5] px-4 py-3.5 text-[16px] sm:text-[18px] font-extrabold text-[#141B29] break-words">
            {share.query}
          </p>
        ) : (
          <ul className="m-0 p-0 list-none grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
            {share.names.map((name, idx) => (
              <li
                key={idx}
                style={{ background: getAdaptiveSwatch(NAME_SWATCHES[idx]) }}
                className="rounded-[14px] border-[1.5px] border-[#141B29] px-4 py-3.5 text-[16px] sm:text-[18px] font-extrabold leading-snug text-[#141B29] break-words min-w-0"
              >
                {name}
              </li>
            ))}
          </ul>
        )}

        {(share.priority || share.budget) && (
          <dl className="m-0 space-y-1.5 text-[13.5px] sm:text-[14px] text-[#3B4454]">
            {share.priority && (
              <div className="break-words">
                <dt className="inline font-bold text-[#141B29]">
                  Yang paling penting:{" "}
                </dt>
                <dd className="inline m-0">{share.priority}</dd>
              </div>
            )}
            {share.budget && (
              <div className="break-words">
                <dt className="inline font-bold text-[#141B29]">Max budget: </dt>
                <dd className="inline m-0">{share.budget}</dd>
              </div>
            )}
          </dl>
        )}

        <div className="pt-4 border-t-[1.5px] border-[#E2E5EB] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="m-0 text-[13px] leading-[1.5] text-[#4C5667]">
            Hasil ceknya gak ikut dibagikan. Isiannya udah Otti siapin, tinggal
            kamu cek sendiri.
          </p>
          <Link
            href={`/${buildPrefillHash(share)}`}
            className="btn-pop h-[48px] px-6 text-[15px] inline-flex items-center justify-center gap-2 no-underline shrink-0"
          >
            {isDiscover ? (
              <Compass className="w-4 h-4" />
            ) : (
              <ArrowLeftRight className="w-4 h-4" />
            )}
            <span>{isDiscover ? "Cariin versi kamu" : "Adu versi kamu"}</span>
            <ArrowRight className="w-4 h-4 stroke-[2.5]" />
          </Link>
        </div>
      </section>

      {!isDiscover && <SharePoll shareId={share.id} names={share.names} />}
    </div>
  );
}

export default function SharedComparisonPage({ params }: SharePageProps) {
  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-30 bg-[#F6F5F0]/95 backdrop-blur-sm border-b-[1.5px] border-[#141B29]">
        <div className="max-w-[1120px] mx-auto px-4 sm:px-5 h-[58px] sm:h-[66px] flex items-center justify-between gap-2.5">
          <Link
            href="/"
            className="flex items-center gap-2 sm:gap-2.5 no-underline shrink-0"
          >
            <Image
              src="/otti-avatar.jpg"
              alt="Otti"
              width={38}
              height={38}
              priority
              className="w-9 h-9 sm:w-[38px] sm:h-[38px] rounded-[11px] border-[1.5px] border-[#141B29] shadow-[0_2px_0_#141B29] object-cover bg-[#F3E4B8] shrink-0"
            />
            <span className="font-extrabold text-[19px] sm:text-[21px] tracking-tight text-[#141B29]">
              Otti
            </span>
          </Link>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle />
            <Link
              href="/"
              className="btn-pop px-3.5 sm:px-4 py-2 text-[12.5px] sm:text-[13px] inline-flex items-center gap-1.5 no-underline shrink-0"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Bandingin barang lain</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1120px] w-full mx-auto px-4 sm:px-5 py-6 sm:py-8">
        <Suspense
          fallback={
            <div className="pop-box p-8 text-center space-y-2">
              <div className="text-[16px] font-extrabold text-[#141B29]">
                Lagi buka catatan perbandingan Otti...
              </div>
              <div className="text-[13px] text-[#4C5667]">
                Tunggu sebentar ya, datanya lagi ditarik.
              </div>
            </div>
          }
        >
          <SharedComparisonBody params={params} />
        </Suspense>
      </main>

      <footer className="border-t-[1.5px] border-[#141B29] bg-white py-5 mt-8">
        <div className="max-w-[1120px] mx-auto px-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2.5 text-[12.5px] text-[#4C5667]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-[#141B29]">
              Otti · Si Kecil Anti-Ketipu Iklan
            </span>
            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#F6F5F0] text-[#4C5667] border border-[#141B29]/30">
              v{APP_VERSION}
            </span>
          </div>
          <span>
            Next.js + TypeScript · Gemini AI + Google Search Grounding
          </span>
        </div>
      </footer>
    </div>
  );
}
