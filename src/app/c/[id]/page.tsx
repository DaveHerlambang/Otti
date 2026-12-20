import { Suspense } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftRight, Calendar } from "lucide-react";
import { ComparisonWorkspace } from "@/components/ComparisonWorkspace";
import { ThemeToggle } from "@/components/ThemeToggle";
import { getSharedComparison } from "@/lib/storage";
import { APP_VERSION } from "@/lib/version";

interface SharePageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({
  params,
}: SharePageProps): Promise<Metadata> {
  const { id } = await params;
  const record = await getSharedComparison(id);

  if (!record) {
    return {
      title: "Perbandingan tidak ditemukan · Otti",
      description:
        "Link perbandingan ini belum ada atau udah gak tersedia. Coba bandingin barangmu sendiri bareng Otti!",
    };
  }

  const productNames = record.dataset.items.map((it) => it.name).join(" vs ");
  const title = `${productNames} · Otti`;
  const description = record.dataset.headline;

  return {
    title,
    description,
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
  const record = await getSharedComparison(id);

  if (!record) {
    notFound();
  }

  const formattedDate = (() => {
    try {
      return new Intl.DateTimeFormat("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(new Date(record.createdAt));
    } catch {
      return "";
    }
  })();

  return (
    <div className="space-y-4">
      <div className="pop-box bg-[#FAF9F5] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-[12.5px] sm:text-[13px]">
        <div className="flex flex-wrap items-center gap-2 text-[#4C5667]">
          <span className="inline-flex items-center gap-1.5 font-extrabold px-2.5 py-0.5 rounded-full bg-[#DCE7F5] text-[#1E3A8A] border border-[#141B29] text-[11.5px]">
            Hasil Share Otti
          </span>
          {formattedDate && (
            <span className="inline-flex items-center gap-1 font-semibold">
              <Calendar className="w-3.5 h-3.5" />
              Disimpan {formattedDate}
            </span>
          )}
          <span className="hidden sm:inline text-[#647084]">
            · Kamu tetap bisa ganti vibe, buka tabel/map, &amp; bongkar klaimnya.
          </span>
        </div>
        <Link
          href="/"
          className="hidden sm:inline-flex btn-pop px-3.5 py-1.5 text-[12.5px] items-center justify-center gap-1.5 no-underline shrink-0"
        >
          <ArrowLeftRight className="w-3.5 h-3.5" />
          <span>Bandingin barang lain</span>
        </Link>
      </div>

      <ComparisonWorkspace
        dataset={record.dataset}
        meta={null}
        sharedId={record.id}
        readOnly
      />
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
