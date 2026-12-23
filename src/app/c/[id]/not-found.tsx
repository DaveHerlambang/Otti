import Image from "next/image";
import Link from "next/link";
import { ArrowLeftRight } from "lucide-react";

export default function SharedComparisonNotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center px-5 py-12 bg-[#F6F5F0]">
      <div className="pop-box max-w-[440px] w-full p-6 sm:p-8 text-center space-y-4">
        <div className="w-24 h-24 rounded-[18px] border-[1.5px] border-[#141B29] shadow-[0_3px_0_#141B29] mx-auto overflow-hidden bg-[#F3E4B8]">
          <Image
            src="/otti-inspect.jpg"
            alt="Otti bingung cari link"
            width={96}
            height={96}
            className="w-full h-full object-cover"
          />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-[20px] sm:text-[22px] font-extrabold text-[#141B29]">
            Link perbandingannya gak ketemu nih
          </h1>
          <p className="text-[13.5px] text-[#4C5667] leading-relaxed">
            Bisa jadi link-nya salah ketik atau udah lewat 90 hari. Yuk langsung
            bandingin barang incaranmu sendiri bareng Otti!
          </p>
        </div>
        <Link
          href="/"
          className="btn-pop px-5 py-2.5 text-[14px] inline-flex items-center justify-center gap-2 no-underline"
        >
          <ArrowLeftRight className="w-4 h-4" />
          <span>Buka Otti sekarang</span>
        </Link>
      </div>
    </div>
  );
}
