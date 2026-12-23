"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import type { ShareVotes } from "@/lib/schema";

interface SharePollProps {
  shareId: string;
  names: string[];
}

export function SharePoll({ shareId, names }: SharePollProps) {
  const [votes, setVotes] = useState<ShareVotes | null>(null);
  const [isVoting, setIsVoting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endpoint = `/api/share/${shareId}/vote`;

  useEffect(() => {
    let active = true;
    fetch(endpoint)
      .then((res) => (res.ok ? res.json() : null))
      .then((json: ShareVotes | null) => {
        if (active && json) setVotes(json);
      })
      .catch(() => {
        // Voting still works without knowing an earlier vote
      });
    return () => {
      active = false;
    };
  }, [endpoint]);

  async function handleVote(choice: number) {
    if (isVoting) return;
    setError(null);
    setIsVoting(true);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ choice }),
      });
      const json = (await res.json()) as ShareVotes & { error?: string };
      if (res.ok) setVotes(json);
      else setError(json.error || "Suaramu belum masuk. Coba lagi ya.");
    } catch {
      setError("Koneksi lagi putus, suaramu belum masuk. Coba lagi ya.");
    } finally {
      setIsVoting(false);
    }
  }

  const counts = votes?.counts ?? null;
  const total = counts?.reduce((sum, n) => sum + n, 0) ?? 0;

  return (
    <section className="pop-box p-4 sm:p-6 space-y-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-[17px] sm:text-[19px] font-extrabold text-[#141B29]">
          Kamu tim mana?
        </h2>
        <span
          className="text-[12.5px] font-semibold text-[#4C5667]"
          aria-live="polite"
        >
          {counts ? `${total} suara` : "Hasilnya muncul habis kamu milih"}
        </span>
      </div>

      <div className="space-y-2.5">
        {names.map((name, idx) => {
          const percent = counts && total ? (counts[idx] / total) * 100 : 0;
          const isMine = votes?.choice === idx;
          return (
            <button
              key={idx}
              type="button"
              disabled={isVoting || Boolean(counts)}
              onClick={() => handleVote(idx)}
              className={`relative w-full min-h-[46px] overflow-hidden rounded-[13px] border-[1.5px] border-[#141B29] bg-white px-3.5 py-2.5 text-left text-[14px] font-bold text-[#141B29] flex items-center justify-between gap-3 transition-colors ${
                counts ? "" : "cursor-pointer hover:bg-[#DCE7F5]"
              }`}
            >
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 bg-[#DCE7F5] transition-[width] duration-500"
                style={{ width: `${percent}%` }}
              />
              <span className="relative min-w-0 break-words">{name}</span>
              {counts && (
                <span className="relative inline-flex items-center gap-1.5 shrink-0 font-mono text-[12.5px]">
                  {isMine && (
                    <Check
                      className="w-3.5 h-3.5 stroke-[3] text-[#0F766E]"
                      aria-label="Pilihan kamu"
                    />
                  )}
                  {Math.round(percent)}%
                </span>
              )}
            </button>
          );
        })}
      </div>

      {error && (
        <p role="alert" className="m-0 text-[13px] font-bold text-[#9F3A4C]">
          {error}
        </p>
      )}
    </section>
  );
}
