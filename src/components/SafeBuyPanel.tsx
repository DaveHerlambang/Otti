"use client";

import { useState } from "react";
import { Check, ExternalLink, ShieldAlert } from "lucide-react";
import type { CategoryKey, ProductItem } from "@/lib/schema";
import { checkBpomList, describeBpomReason } from "@/lib/bpom";
import { BPOM_LIST } from "@/lib/bpom-list";
import { formatCheckedAt } from "@/lib/checked-at";

export const SAFE_BUY_PANEL_ID = "safe-buy-panel";

const OFFICIAL_LINKS = [
  { label: "Cek izin edar di BPOM", url: "https://cekbpom.pom.go.id/" },
  { label: "Cek sertifikat halal di BPJPH", url: "https://bpjph.halal.go.id/" },
];

const CHECKLIST = [
  "Beli di toko resmi brand-nya, bukan toko yang cuma pakai logonya.",
  "Cari nomor izin edar di kemasan (NA diikuti 11 angka), terus cocokin nama produknya di situs BPOM.",
  "Pastiin segelnya utuh dan tanggal kedaluwarsanya kebaca.",
  "Pilih toko yang mau terima retur kalau barangnya ternyata palsu.",
];

const PILL_CLASS =
  "inline-flex items-center gap-1 rounded-full border border-[#141B29] bg-white px-3 py-2 text-[12.5px] font-extrabold text-[#141B29] cursor-pointer no-underline hover:bg-[#F6F5F0]";

interface SafeBuyPanelProps {
  items: ProductItem[];
  category?: CategoryKey;
}

/** Compares names with a dated BPOM list. It never says that a product is safe. */
export function SafeBuyPanel({ items, category }: SafeBuyPanelProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const results = items.map((item) => ({ item, ...checkBpomList(item.name, category) }));
  if (category !== "skincare" && results.every((r) => r.result === "none")) return null;

  const listDate = formatCheckedAt(BPOM_LIST.publishedOn);

  async function copyName(item: ProductItem) {
    try {
      await navigator.clipboard.writeText(item.name);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId(null), 2600);
    } catch {
      // The name stays selectable on the page
      setCopiedId(null);
    }
  }

  return (
    <section
      id={SAFE_BUY_PANEL_ID}
      data-otti-ledge
      aria-labelledby={`${SAFE_BUY_PANEL_ID}-title`}
      className="pop-box p-4 sm:p-6 flex flex-col gap-4"
    >
      <div className="flex items-start gap-2.5">
        <span className="w-8 h-8 rounded-[10px] bg-[#F3E4B8] text-[#3B2F10] border-[1.5px] border-[#141B29] flex items-center justify-center shrink-0">
          <ShieldAlert className="w-4 h-4" />
        </span>
        <div>
          <h3
            id={`${SAFE_BUY_PANEL_ID}-title`}
            className="text-[16px] font-extrabold text-[#141B29]"
          >
            Aman dibeli?
          </h3>
          <p className="m-0 text-[12.5px] leading-[1.5] text-[#4C5667]">
            Otti cuma nyocokin nama barang sama{" "}
            <a
              href={BPOM_LIST.url}
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-[#1E40AF] underline"
            >
              daftar temuan BPOM {listDate}
            </a>
            , bukan ngecek langsung ke BPOM.
          </p>
        </div>
      </div>

      <ul className="m-0 p-0 list-none flex flex-col gap-2.5">
        {results.map(({ item, result, entry }) => (
          <li
            key={item.id}
            className={`rounded-[13px] border-[1.5px] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-[13px] leading-[1.5] ${
              result === "listed"
                ? "border-[#9F3A4C] bg-[#FBF3F4] text-[#7D2434]"
                : result === "similar"
                  ? "border-[#141B29] bg-[#F3E4B8] text-[#3B2F10]"
                  : "border-[#E2E5EB] bg-white text-[#4C5667]"
            }`}
          >
            <div className="min-w-0">
              <strong className="block text-[14px] text-[#141B29]">{item.name}</strong>
              {result === "listed" && entry ? (
                <>
                  <strong>Tahan dulu, jangan dibeli.</strong> Namanya sama dengan &ldquo;
                  {entry.product}&rdquo; di daftar itu: {describeBpomReason(entry)}.
                </>
              ) : result === "similar" && entry ? (
                <>
                  Mirip dengan &ldquo;{entry.product}&rdquo; di daftar itu. Masalah
                  produk itu: {describeBpomReason(entry)}. Belum tentu produk yang sama, jadi cek
                  sendiri dulu ya.
                </>
              ) : (
                "Namanya gak ada di daftar itu. Tapi ini bukan jaminan aman, jadi tetap cek nomor izin edarnya ya."
              )}
            </div>
            <button
              type="button"
              onClick={() => copyName(item)}
              aria-label={`Salin nama ${item.name}`}
              className={`${PILL_CLASS} shrink-0 self-start sm:self-center`}
            >
              {copiedId === item.id && <Check className="w-3.5 h-3.5 stroke-[3]" />}
              <span aria-live="polite">
                {copiedId === item.id ? "Disalin!" : "Salin nama"}
              </span>
            </button>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap gap-2">
        {OFFICIAL_LINKS.map((link) => (
          <a
            key={link.url}
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className={PILL_CLASS}
          >
            {link.label}
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        ))}
      </div>

      <div className="flex flex-col gap-1.5 text-[13px] leading-[1.5] text-[#141B29]">
        <strong>Sebelum checkout:</strong>
        <ul className="m-0 p-0 list-none flex flex-col gap-1.5">
          {CHECKLIST.map((text) => (
            <li key={text} className="flex items-start gap-2">
              <span
                aria-hidden="true"
                className="w-3.5 h-3.5 rounded-[4px] border-[1.5px] border-[#141B29] shrink-0 mt-[3px]"
              />
              <span>{text}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
