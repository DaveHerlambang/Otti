import { Check, CircleHelp, Minus, X } from "lucide-react";
import type { CategoryKey, CheckAnswer, ProductItem } from "@/lib/schema";
import { checkBpomList } from "@/lib/bpom";
import { ANSWER_LABELS, CHECKLISTS } from "@/lib/scoring";

const ANSWER_ICONS: Record<CheckAnswer, { Icon: typeof Check; className: string }> = {
  yes: { Icon: Check, className: "text-[#0F766E]" },
  partly: { Icon: Minus, className: "text-[#1E40AF]" },
  no: { Icon: X, className: "text-[#9F3A4C]" },
  unknown: { Icon: CircleHelp, className: "text-[#647084]" },
};

interface ScoreReasonsProps {
  item: ProductItem;
  category?: CategoryKey;
  hasCostRanking: boolean;
}

/** The checklist behind a product's scores. Presets have none and show nothing. */
export function ScoreReasons({ item, category, hasCostRanking }: ScoreReasonsProps) {
  const { checks, scores } = item;
  if (!checks) return null;

  const definitions = CHECKLISTS[category ?? "other"];
  const answerOf = (key: string) => checks[key] ?? { answer: "unknown" as const };
  const known = definitions.filter((def) => answerOf(def.key).answer !== "unknown").length;
  const isListed = checkBpomList(item.name, category).result === "listed";

  return (
    <details className="group rounded-[13px] border-[1.5px] border-[#E2E5EB] bg-white text-[12.5px] leading-[1.45] text-[#141B29]">
      <summary className="px-3 py-2.5 cursor-pointer font-extrabold text-[#1E40AF]">
        Kenapa skornya segini?
        <span className="block font-semibold text-[#4C5667]">
          Datanya ketemu {known} dari {definitions.length}
        </span>
      </summary>
      <div className="px-3 pb-3 flex flex-col gap-3">
        {isListed && (
          <p className="m-0 font-bold text-[#9F3A4C]">
            Skornya ditahan rendah karena namanya ada di daftar temuan BPOM.
          </p>
        )}
        <p className="m-0">
          <strong>Ramah dompet:</strong>{" "}
          {hasCostRanking
            ? `${scores.hemat}, dihitung dari biayanya`
            : "gak ikut dihitung karena biayanya belum bisa dibandingkan"}
        </p>
        {(
          [
            { key: "nyaman", label: "Enak buat daily" },
            { key: "awet", label: "Long-term / awet" },
          ] as const
        ).map((dimension) => (
          <div key={dimension.key} className="flex flex-col gap-1.5">
            <strong>
              {dimension.label}: {scores[dimension.key]}
            </strong>
            <ul className="m-0 p-0 list-none flex flex-col gap-1.5">
              {definitions
                .filter((def) => def.dimension === dimension.key)
                .map((def) => {
                  const { answer, reason, lowered } = answerOf(def.key);
                  const { Icon, className } = ANSWER_ICONS[answer];
                  return (
                    <li key={def.key} className="flex items-start gap-1.5">
                      <Icon
                        aria-hidden="true"
                        className={`w-3.5 h-3.5 shrink-0 mt-0.5 stroke-[3] ${className}`}
                      />
                      <span className="min-w-0 break-words">
                        {def.label}?{" "}
                        <strong>{ANSWER_LABELS[answer]}</strong>
                        {reason && (
                          <span className="text-[#4C5667]">
                            , {reason}
                            {lowered === "spec" && " (baru dari spek, belum ada review)"}
                            {lowered === "vague" && " (buktinya belum lengkap)"}
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}
      </div>
    </details>
  );
}
