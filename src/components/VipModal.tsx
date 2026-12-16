"use client";

import { useState } from "react";
import Image from "next/image";
import { KeyRound, ShieldCheck, X } from "lucide-react";
import type { QuotaStatus } from "@/lib/schema";

interface VipModalProps {
  open: boolean;
  quota: QuotaStatus;
  onClose: () => void;
  onUnlocked: (code: string, quota: QuotaStatus) => void;
}

export function VipModal({ open, quota, onClose, onUnlocked }: VipModalProps) {
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim()) return;
    setLoading(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/quota", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim() }),
      });
      const json = (await res.json()) as {
        valid: boolean;
        message: string;
        quota?: QuotaStatus;
      };

      if (res.ok && json.valid && json.quota) {
        setFeedback({ ok: true, text: json.message });
        onUnlocked(code.trim().toUpperCase(), json.quota);
      } else {
        setFeedback({
          ok: false,
          text: json.message || "Kodenya belum cocok nih.",
        });
      }
    } catch {
      setFeedback({ ok: false, text: "Gagal cek kode, coba lagi bentar ya." });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#141B29]/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vip-modal-title"
      onClick={onClose}
    >
      <div
        className="pop-box max-w-[420px] w-full overflow-hidden fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Pop-Bento Header Strip */}
        <div
          className={`px-5 py-4 border-b-[1.5px] border-[#141B29] flex items-center justify-between gap-3 ${
            quota.isVip ? "bg-[#DDEBE4]" : "bg-[#F3E4B8]"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Image
              src="/otti-avatar.jpg"
              alt="Otti"
              width={40}
              height={40}
              className="w-10 h-10 rounded-[11px] border-[1.5px] border-[#141B29] object-cover shrink-0 bg-[#F3E4B8]"
            />
            <div className="min-w-0">
              <h3
                id="vip-modal-title"
                className="text-[17px] font-extrabold leading-tight text-[#141B29]"
              >
                {quota.isVip ? "VIP Pass Otti aktif" : "Kuota Otti & VIP Pass"}
              </h3>
              <p className="text-[12px] font-semibold text-[#3B2F10]/80 mt-0.5">
                Reset otomatis tiap 00:00 WIB
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="w-8 h-8 rounded-full bg-white hover:bg-[#FAFBFD] border-[1.5px] border-[#141B29] cursor-pointer flex items-center justify-center shrink-0 text-[#141B29]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 bg-white">
          {/* Quota Mini Bento Tiles */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-[13px] border-[1.5px] border-[#141B29] bg-[#F6F5F0] p-3 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[#647084]">
                Kuota kamu
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`w-2.5 h-2.5 rounded-full border border-[#141B29] shrink-0 ${
                    quota.isVip || quota.remaining > 0
                      ? "bg-[#0F766E]"
                      : "bg-[#9F3A4C]"
                  }`}
                />
                <span className="text-[18px] font-extrabold text-[#141B29] leading-none">
                  {quota.isVip
                    ? "Unlimited"
                    : `${quota.remaining}/${quota.limit}`}
                </span>
              </div>
              <div className="text-[11px] text-[#4C5667]">
                {quota.isVip ? "Bebas pakai hari ini" : "Sisa cek custom"}
              </div>
            </div>

            <div className="rounded-[13px] border-[1.5px] border-[#141B29] bg-[#F6F5F0] p-3 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[#647084]">
                Kuota harian web
              </div>
              <div className="font-mono text-[18px] font-extrabold text-[#1E40AF] leading-none">
                {quota.globalRemaining}/{quota.globalLimit}
              </div>
              <div className="text-[11px] text-[#4C5667]">
                Preset selalu gratis
              </div>
            </div>
          </div>

          <p className="text-[13.5px] leading-[1.55] text-[#4C5667] m-0">
            Biar Otti tetap gratis buat semua dan gak tepar, bedah custom
            dibatasi{" "}
            <strong className="text-[#141B29]">{quota.limit}×/hari</strong> per
            perangkat. Punya kode VIP atau Recruiter Pass? Buka akses penuh biar
            Otti lembur buat kamu.
          </p>

          {/* VIP Pass Form */}
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="space-y-1.5">
              <label
                htmlFor="vipCodeInput"
                className="block text-[12.5px] font-extrabold text-[#141B29]"
              >
                Masukkan kode pass
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[#647084] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="vipCodeInput"
                  type="text"
                  autoCapitalize="characters"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Contoh: HR2026"
                  className="w-full h-[46px] rounded-[13px] border-[1.5px] border-[#141B29] bg-[#F6F5F0] focus:bg-white pl-10 pr-4 text-[16px] sm:text-[14.5px] font-semibold tracking-wide text-[#141B29] placeholder:font-normal placeholder:tracking-normal placeholder-[#8C96A8] outline-none focus:ring-2 focus:ring-[#1E40AF]/25"
                />
              </div>
            </div>

            {feedback && (
              <div
                className={`rounded-[11px] border-[1.5px] px-3.5 py-2 text-[12.5px] font-bold ${
                  feedback.ok
                    ? "bg-[#DDEBE4] border-[#0F766E] text-[#174D3C]"
                    : "bg-[#FBF3F4] border-[#9F3A4C] text-[#7D2434]"
                }`}
              >
                {feedback.text}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !code.trim()}
              className="btn-pop w-full h-[46px] text-[14.5px] inline-flex items-center justify-center gap-2"
            >
              {loading ? "Lagi ngecek kode..." : "Unlock VIP Pass"}
            </button>
          </form>

          {/* Subtle Storage Footer */}
          <div className="pt-3 border-t border-[#E2E5EB] flex items-center justify-center gap-1.5 text-[11.5px] font-semibold text-[#647084]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#1E40AF] shrink-0" />
            <span>
              Storage:{" "}
              {quota.storageBackend === "firestore"
                ? "Cloud Firestore"
                : "Local Memory"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
