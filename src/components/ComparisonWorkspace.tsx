"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Globe,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Wallet,
  X,
} from "lucide-react";
import type {
  AddContenderResponse,
  AskFollowUpResponse,
  BudgetFit,
  CompareMeta,
  ComparisonDataset,
  FollowUpTurn,
  PersonalRecommendation,
  PresetVibeKey,
  ProductItem,
  RecommendResponse,
  VibeKey,
} from "@/lib/schema";
import { cleanShareText, SHARE_LIMITS } from "@/lib/share-card";
import { getAdaptiveSwatch } from "@/lib/swatch";
import { checkBpomList } from "@/lib/bpom";
import { describeStalePrice, formatCheckedAt } from "@/lib/checked-at";
import { formatIdr } from "@/lib/rupiah";
import { headlineNamesOther, rankItems } from "@/lib/scoring";
import { isItemAudited } from "@/lib/tco";
import {
  applyUserPrices,
  isMonthlyPrice,
  repriceRecommendation,
  type PriceEdits,
} from "@/lib/user-price";
import { PriceEditForm } from "./PriceEditForm";
import { SAFE_BUY_PANEL_ID, SafeBuyPanel } from "./SafeBuyPanel";
import { ScoreReasons } from "./ScoreReasons";

type ViewMode = "cards" | "rows" | "map";

const VIBE_OPTIONS: Array<{ key: PresetVibeKey; label: string }> = [
  { key: "balanced", label: "Balance aja" },
  { key: "hemat", label: "Budget friendly" },
  { key: "nyaman", label: "Enak buat daily" },
  { key: "awet", label: "Long-term / awet" },
];

const SHARE_INPUT_CLASS =
  "w-full h-[42px] rounded-[12px] border-[1.5px] border-[#141B29] bg-white px-3 text-[16px] sm:text-[13.5px] font-semibold text-[#141B29] outline-none focus:ring-2 focus:ring-[#1E40AF]/25";

const BUDGET_FIT_STYLE: Record<
  BudgetFit,
  { label: string; className: string }
> = {
  within: {
    label: "Masuk budget",
    className: "bg-[#DDEBE4] text-[#174D3C] border-[#141B29]",
  },
  tight: {
    label: "Mepet budget",
    className: "bg-[#F3E4B8] text-[#3B2F10] border-[#141B29]",
  },
  over: {
    label: "Over budget",
    className: "bg-[#F3DCE0] text-[#7D2434] border-[#141B29]",
  },
  unknown: {
    label: "Budget belum pasti",
    className: "bg-[#F6F5F0] text-[#4C5667] border-[#CBD3DF]",
  },
};

function describeCost(item: ProductItem): {
  label: string;
  value: string;
  note?: string;
} {
  const { costBasis, effectiveCostIdr, costNote } = item.costData ?? {};
  if (costBasis === "annual" && effectiveCostIdr !== undefined) {
    return { label: "Biaya 12 bulan", value: formatIdr(effectiveCostIdr), note: costNote };
  }
  if (costBasis === "unit") {
    return { label: "Harga per isi", value: item.realPrice, note: costNote };
  }
  return { label: "Hitungan aslinya", value: item.realPrice };
}

/** What the user typed for this run, used to prefill the share form. */
export interface ShareSeed {
  kind: "compare" | "discover";
  names: string[];
  query: string;
}

interface ShareDraft {
  names: string[];
  query: string;
  priority: string;
  budget: string;
}

interface ComparisonWorkspaceProps {
  dataset: ComparisonDataset;
  meta: CompareMeta | null;
  shareSeed: ShareSeed;
  initialPriority?: string;
  initialBudget?: string;
  vipCode?: string | null;
  isAuditing?: boolean;
  onDatasetChange?: (next: ComparisonDataset) => void;
  onOttiReact?: (tag: "bs_alert" | "celebrate", bubble?: string) => void;
}

export function ComparisonWorkspace({
  dataset: original,
  meta,
  shareSeed,
  initialPriority = "",
  initialBudget = "",
  vipCode = null,
  isAuditing = false,
  onDatasetChange,
  onOttiReact,
}: ComparisonWorkspaceProps) {
  const [activeView, setActiveView] = useState<ViewMode>("cards");
  // The user's own prices never leave this component's state, except in questions to Otti
  const [priceEdits, setPriceEdits] = useState<PriceEdits>({});
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const dataset = useMemo(
    () => applyUserPrices(original, priceEdits),
    [original, priceEdits]
  );
  const editedCount = dataset.items.filter((it) => it.priceFromUser).length;

  const [overrideRec, setOverrideRec] = useState<{
    rec: PersonalRecommendation;
    /** The prices it was written for. */
    items: ProductItem[];
  } | null>(null);
  const [userPickedVibe, setUserPickedVibe] = useState<VibeKey | null>(null);
  const recommendation = useMemo(() => {
    const rec = overrideRec?.rec ?? original.recommendation;
    const writtenFor = overrideRec?.items ?? original.items;
    if (!rec) return null;
    return writtenFor === dataset.items
      ? rec
      : repriceRecommendation(rec, writtenFor, dataset.items, dataset.category);
  }, [overrideRec, original, dataset]);
  const activeVibe: VibeKey =
    userPickedVibe ?? (recommendation ? "custom" : "balanced");
  const [customPanelOpen, setCustomPanelOpen] = useState(false);
  const [customPriorityInput, setCustomPriorityInput] =
    useState(initialPriority);
  const [maxBudgetInput, setMaxBudgetInput] = useState(initialBudget);
  const [isRecommending, setIsRecommending] = useState(false);
  const [recError, setRecError] = useState<string | null>(null);
  const [recLatencyMs, setRecLatencyMs] = useState<number | null>(null);

  const [showRealCost, setShowRealCost] = useState(true);
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [openClaims, setOpenClaims] = useState<Record<string, boolean>>({});
  const [mobilePair, setMobilePair] = useState<[string, string] | null>(null);
  const [pickerSide, setPickerSide] = useState<"left" | "right" | null>(null);
  const [selectedMapId, setSelectedMapId] = useState<string>(
    original.recommendation?.recommendedItemId ?? original.items[0]?.id ?? ""
  );

  // Phase 2: Incremental "+ Tambah penantang" state
  const [addPanelOpen, setAddPanelOpen] = useState(false);
  const [newCandidateInput, setNewCandidateInput] = useState("");
  const [isAddingContender, setIsAddingContender] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const [isRetryingAudit, setIsRetryingAudit] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const auditUnfinished =
    !isAuditing &&
    dataset.auditStatus !== undefined &&
    dataset.auditStatus !== "done";

  // Phase 2: Smart Clarifier chip loading indicator
  const [activeClarifier, setActiveClarifier] = useState<string | null>(null);

  // Phase 2: Bounded Follow-Up Q&A ("Tanya Lanjutan ke Otti", max 3 turns)
  const [askOpen, setAskOpen] = useState(false);
  const [askInput, setAskInput] = useState("");
  const [askHistory, setAskHistory] = useState<
    Array<FollowUpTurn & { suggestedPickId?: string | null }>
  >([]);
  const [remainingTurns, setRemainingTurns] = useState(3);
  const [isAsking, setIsAsking] = useState(false);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [typingState, setTypingState] = useState<{
    turnIndex: number;
    visibleChars: number;
  } | null>(null);
  const [askError, setAskError] = useState<string | null>(null);

  // Share link with inputs only (/c/[id]) + direct PNG download
  const [typedNames, setTypedNames] = useState(shareSeed.names);
  const [shareDraft, setShareDraft] = useState<ShareDraft | null>(null);
  const [isSharing, setIsSharing] = useState(false);
  const [sharePath, setSharePath] = useState<string | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const [isDownloadingPng, setIsDownloadingPng] = useState(false);
  const [pngSaved, setPngSaved] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);

  async function copyShareLink(path: string) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2600);
    } catch {
      // The link stays visible with its own "Buka" action
      setShareCopied(false);
    }
  }

  async function handleShareClick() {
    setShareError(null);
    if (sharePath) {
      await copyShareLink(sharePath);
      return;
    }
    if (shareDraft) {
      setShareDraft(null);
      return;
    }
    setShareDraft({
      // Links, pasted text and screenshots have no typed name to reuse
      names: dataset.items.map(
        (it, idx) =>
          cleanShareText(typedNames[idx], SHARE_LIMITS.name) ||
          cleanShareText(it.name, SHARE_LIMITS.name)
      ),
      query: cleanShareText(shareSeed.query, SHARE_LIMITS.query),
      priority: cleanShareText(customPriorityInput, SHARE_LIMITS.priority),
      budget: cleanShareText(maxBudgetInput, SHARE_LIMITS.budget),
    });
  }

  async function handleCreateShare(e: React.FormEvent) {
    e.preventDefault();
    if (!shareDraft || isSharing) return;
    setShareError(null);
    setIsSharing(true);
    try {
      const budget = shareDraft.budget.trim() || undefined;
      const res = await fetch("/api/share", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(vipCode ? { "x-vip-code": vipCode } : {}),
        },
        body: JSON.stringify(
          shareSeed.kind === "discover"
            ? { kind: "discover", query: shareDraft.query, budget }
            : {
                kind: "compare",
                names: shareDraft.names.filter((name) => name.trim()),
                priority: shareDraft.priority.trim() || undefined,
                budget,
              }
        ),
      });
      const json = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !json.url) {
        setShareError(json.error || "Gagal bikin link share. Coba ulang ya.");
        return;
      }
      setSharePath(json.url);
      setShareDraft(null);
      await copyShareLink(json.url);
      onOttiReact?.("celebrate", "Link share siap! Tinggal lempar ke temenmu!");
    } catch {
      setShareError("Koneksi lagi putus, gagal bikin link share.");
    } finally {
      setIsSharing(false);
    }
  }

  async function handleDownloadPng() {
    if (isDownloadingPng || isAuditing) return;
    setShareError(null);
    setIsDownloadingPng(true);
    try {
      const res = await fetch("/api/card", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(vipCode ? { "x-vip-code": vipCode } : {}),
        },
        body: JSON.stringify({
          dataset: recommendation ? { ...dataset, recommendation } : dataset,
        }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setShareError(json.error || "Gagal bikin gambar PNG. Coba klik lagi ya.");
        return;
      }
      const objectUrl = URL.createObjectURL(await res.blob());
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `otti-laporan-${new Date().toISOString().slice(0, 10)}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);

      setPngSaved(true);
      window.setTimeout(() => setPngSaved(false), 2600);
      onOttiReact?.("celebrate", "Kartu PNG udah tersimpan!");
    } catch {
      setShareError("Koneksi lagi putus, gagal simpan gambar PNG.");
    } finally {
      setIsDownloadingPng(false);
    }
  }

  async function handleRetryAudit() {
    if (isRetryingAudit || isAddingContender) return;
    setAuditError(null);
    setIsRetryingAudit(true);
    try {
      const res = await fetch("/api/compare/audit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(vipCode ? { "x-vip-code": vipCode } : {}),
        },
        body: JSON.stringify({
          // The answer replaces the original, so it must not contain the user's prices
          dataset: original,
          customPriority: initialPriority.trim() || undefined,
          maxBudget: initialBudget.trim() || undefined,
        }),
      });
      const json = (await res.json()) as {
        dataset?: ComparisonDataset;
        error?: string;
      };
      if (!res.ok || !json.dataset) {
        setAuditError(json.error || "Auditnya masih gagal. Coba lagi ya.");
        return;
      }
      onDatasetChange?.(json.dataset);
      if (json.dataset.auditStatus === "done") {
        onOttiReact?.("celebrate", "Audit selesai — klaim iklan udah dibedah!");
      } else {
        setAuditError("Masih ada barang yang belum keaudit. Coba sekali lagi ya.");
      }
    } catch {
      setAuditError("Koneksi lagi putus. Coba klik lagi sebentar ya.");
    } finally {
      setIsRetryingAudit(false);
    }
  }

  useEffect(() => {
    if (!typingState) return;
    const targetTurn = askHistory[typingState.turnIndex];
    if (!targetTurn) return;

    const totalLen = targetTurn.text.length;
    const step = Math.max(2, Math.ceil(totalLen / 55));
    const timer = window.setTimeout(() => {
      setTypingState((prev) => {
        if (!prev || prev.turnIndex !== typingState.turnIndex) return prev;
        const nextChars = prev.visibleChars + step;
        if (nextChars >= totalLen) return null;
        return { turnIndex: prev.turnIndex, visibleChars: nextChars };
      });
    }, 22);

    return () => window.clearTimeout(timer);
  }, [typingState, askHistory]);

  // Without a shared cost basis every `hemat` score is a placeholder
  const hasCostRanking = dataset.costComparison !== "none";

  function getItemScore(item: ProductItem): number {
    if (activeVibe === "custom" && recommendation) {
      return recommendation.itemScores[item.id] ?? item.scores.balanced;
    }
    const presetKey: PresetVibeKey =
      activeVibe === "custom" ? "balanced" : activeVibe;
    return item.scores[presetKey];
  }

  // 100% client-side deterministic re-ranking (0 ms, 0 API calls)
  const { ranked, tied } = useMemo(() => {
    if (activeVibe !== "custom" || !recommendation) {
      const key = activeVibe === "custom" ? "balanced" : activeVibe;
      return rankItems(dataset.items, (it) => it.scores[key]);
    }
    const byScore = rankItems(
      dataset.items,
      (it) => recommendation.itemScores[it.id] ?? it.scores.balanced
    ).ranked;
    // The pick comes first, even if a product that is over budget scores higher
    const isPick = (it: ProductItem) => it.id === recommendation.recommendedItemId;
    return {
      ranked: [...byScore.filter(isPick), ...byScore.filter((it) => !isPick(it))],
      tied: [],
    };
  }, [dataset.items, activeVibe, recommendation]);

  // With a priority picked, first place may differ from the overall verdict on top
  const needsVerdictLabel =
    activeVibe !== "balanced" &&
    (headlineNamesOther(dataset.headline, ranked) ||
      (tied.length === 0 && /beda tipis/i.test(dataset.headline)));

  function getRankBadge(item: ProductItem, rankIdx: number) {
    if (activeVibe === "custom" && recommendation) {
      return recommendation.recommendedItemId === item.id
        ? { isTop: true, short: "PAS", long: "PAS BUAT KAMU" }
        : { isTop: false, short: `OPSI #${rankIdx + 1}`, long: `OPSI #${rankIdx + 1}` };
    }
    if (tied.includes(item)) {
      return { isTop: false, short: "BEDA TIPIS", long: "BEDA TIPIS" };
    }
    return rankIdx === 0
      ? { isTop: true, short: "TOP #1", long: "MOST WORTH IT" }
      : { isTop: false, short: `OPSI #${rankIdx + 1}`, long: `OPSI #${rankIdx + 1}` };
  }

  const recommendedItem = useMemo(() => {
    if (!recommendation?.recommendedItemId) return null;
    return (
      dataset.items.find((it) => it.id === recommendation.recommendedItemId) ??
      null
    );
  }, [dataset.items, recommendation]);

  async function runRecommendationRequest(
    priorityText: string,
    budgetText: string
  ) {
    setRecError(null);
    if (priorityText.length < 3 && budgetText.length < 2) {
      setRecError(
        "Isi minimal salah satu ya: priority kamu atau batas budget maksimal."
      );
      return;
    }

    setIsRecommending(true);
    try {
      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(vipCode ? { "x-vip-code": vipCode } : {}),
        },
        body: JSON.stringify({
          dataset,
          customPriority: priorityText || undefined,
          maxBudget: budgetText || undefined,
          vipCode: vipCode ?? undefined,
        }),
      });

      const json = (await res.json()) as RecommendResponse & { error?: string };
      if (!res.ok) {
        setRecError(
          json.error || "Gagal nyusun rekomendasi personal. Coba lagi ya."
        );
        return;
      }

      setOverrideRec({ rec: json.recommendation, items: dataset.items });
      setSharePath(null);
      setRecLatencyMs(json.meta.latencyMs);
      setUserPickedVibe("custom");
      setCustomPanelOpen(false);
      if (json.recommendation.recommendedItemId) {
        setSelectedMapId(json.recommendation.recommendedItemId);
        onOttiReact?.("celebrate", "Ketemu yang pas buat kondisi kamu!");
      } else {
        onOttiReact?.("bs_alert", "Skip dulu, gak ada yang masuk budget!");
      }
    } catch {
      setRecError("Koneksi lagi bermasalah. Coba klik lagi sebentar ya.");
    } finally {
      setIsRecommending(false);
      setActiveClarifier(null);
    }
  }

  async function handleRunRecommendation(e: React.FormEvent) {
    e.preventDefault();
    await runRecommendationRequest(
      customPriorityInput.trim(),
      maxBudgetInput.trim()
    );
  }

  async function handleClarifierClick(question: string) {
    if (isRecommending) return;
    setActiveClarifier(question);
    setCustomPriorityInput(question);
    await runRecommendationRequest(question, maxBudgetInput.trim());
  }

  async function addContender(candidate: string, isWildcard = false) {
    if (isAddingContender || isAuditing || isRetryingAudit) return;
    setAddError(null);
    if (candidate.length < 2) {
      setAddError("Ketik nama produk atau tempel URL produk dulu ya.");
      return;
    }
    if (dataset.items.length >= 4) {
      setAddError("Maksimal 4 barang dalam satu perbandingan ya.");
      return;
    }

    setIsAddingContender(true);
    try {
      const res = await fetch("/api/compare/add", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(vipCode ? { "x-vip-code": vipCode } : {}),
        },
        body: JSON.stringify({
          dataset: original,
          candidate,
          vipCode: vipCode ?? undefined,
        }),
      });

      const json = (await res.json()) as AddContenderResponse & {
        error?: string;
      };
      if (!res.ok) {
        setAddError(
          json.error || "Gagal nambahin penantang baru. Coba lagi ya."
        );
        return;
      }

      onDatasetChange?.(
        isWildcard ? { ...json.dataset, sleeperPick: null } : json.dataset
      );
      setTypedNames((prev) => {
        const next = dataset.items.map((_, idx) => prev[idx] ?? "");
        return [...next, candidate];
      });
      setSharePath(null);
      setShareDraft(null);
      setOverrideRec(null);
      if (
        activeVibe === "custom" ||
        (activeVibe === "hemat" && json.dataset.costComparison === "none")
      ) {
        setUserPickedVibe("balanced");
      }
      setNewCandidateInput("");
      setAddPanelOpen(false);
      setSelectedMapId(json.addedItemId);
      const fallbackLeftId =
        ranked[0]?.id ?? json.dataset.items[0]?.id ?? json.addedItemId;
      setMobilePair((prev) => [prev?.[0] ?? fallbackLeftId, json.addedItemId]);
      onOttiReact?.("celebrate", "Penantang baru masuk ring! Coba cek deh!");
    } catch {
      setAddError("Koneksi lagi putus. Coba klik lagi sebentar ya.");
    } finally {
      setIsAddingContender(false);
    }
  }

  async function handleAskFollowUp(e: React.FormEvent) {
    e.preventDefault();
    setAskError(null);
    const q = askInput.trim();
    if (q.length < 3 || isAsking || remainingTurns <= 0) return;

    const cleanHistory: FollowUpTurn[] = askHistory.map((h) => ({
      role: h.role,
      text: h.text,
    }));
    const nextOttiIndex = cleanHistory.length + 1;

    setTypingState(null);
    setPendingQuestion(q);
    setAskInput("");
    setIsAsking(true);
    try {
      const res = await fetch("/api/compare/ask", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(vipCode ? { "x-vip-code": vipCode } : {}),
        },
        body: JSON.stringify({
          dataset,
          question: q,
          history: cleanHistory,
          vipCode: vipCode ?? undefined,
        }),
      });
      const json = (await res.json()) as AskFollowUpResponse & {
        error?: string;
      };
      if (!res.ok) {
        setAskError(json.error || "Gagal tanya ke Otti. Coba ulang ya.");
        setAskInput(q);
        return;
      }

      setAskHistory((prev) => [
        ...prev,
        { role: "user", text: q },
        {
          role: "otti",
          text: json.answer,
          suggestedPickId: json.suggestedPickId,
        },
      ]);
      setRemainingTurns(json.remainingTurns);
      const prefersReducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      if (!prefersReducedMotion && json.answer.length > 0) {
        setTypingState({ turnIndex: nextOttiIndex, visibleChars: 0 });
      }
      if (json.suggestedPickId) {
        onOttiReact?.("celebrate", "Nih jawaban jujur Otti buat pertanyaanmu!");
      }
    } catch {
      setAskError("Koneksi lagi bermasalah. Coba kirim ulang ya.");
      setAskInput(q);
    } finally {
      setPendingQuestion(null);
      setIsAsking(false);
    }
  }

  const visibleRowLabels = useMemo(() => {
    if (!onlyDiff) return dataset.rowLabels;
    return dataset.rowLabels.filter((r) => {
      const uniqueVals = new Set(
        ranked.map((it) => (it.rows[r.key] ?? "").trim().toLowerCase())
      );
      return uniqueVals.size > 1;
    });
  }, [dataset.rowLabels, onlyDiff, ranked]);

  const activeMapItem =
    ranked.find((it) => it.id === selectedMapId) ?? ranked[0];

  // Mobile 2-column side-by-side contender pair (defaults to top #1 vs #2)
  const mobileLeft =
    (mobilePair ? ranked.find((it) => it.id === mobilePair[0]) : null) ??
    ranked[0];
  const mobileRight =
    (mobilePair ? ranked.find((it) => it.id === mobilePair[1]) : null) ??
    ranked.find((it) => it.id !== mobileLeft?.id) ??
    ranked[1] ??
    ranked[0];

  const mobilePairItems: Array<{ item: ProductItem; rankIdx: number }> = [
    mobileLeft,
    mobileRight,
  ]
    .filter((it): it is ProductItem => Boolean(it))
    .map((item) => ({
      item,
      rankIdx: ranked.findIndex((r) => r.id === item.id),
    }));

  function handleSelectMobileSide(side: "left" | "right", nextId: string) {
    if (!mobileLeft || !mobileRight) return;
    if (side === "left") {
      if (nextId === mobileRight.id) {
        setMobilePair([nextId, mobileLeft.id]);
      } else {
        setMobilePair([nextId, mobileRight.id]);
      }
    } else {
      if (nextId === mobileLeft.id) {
        setMobilePair([mobileRight.id, nextId]);
      } else {
        setMobilePair([mobileLeft.id, nextId]);
      }
    }
  }

  const mobileVisibleRowLabels = useMemo(() => {
    if (!onlyDiff || !mobileLeft || !mobileRight) return dataset.rowLabels;
    return dataset.rowLabels.filter((r) => {
      const a = (mobileLeft.rows[r.key] ?? "").trim().toLowerCase();
      const b = (mobileRight.rows[r.key] ?? "").trim().toLowerCase();
      return a !== b;
    });
  }, [dataset.rowLabels, onlyDiff, mobileLeft, mobileRight]);

  const sourceBadgeText = useMemo(() => {
    if (!meta) return null;
    if (meta.source === "preset") return "Preset · 0 API call";
    if (meta.source === "cache") return `Cache hit · ${meta.latencyMs}ms`;
    if (meta.source === "gemini")
      return `Gemini Live${meta.grounded ? " + Search" : ""} · ${(
        meta.latencyMs / 1000
      ).toFixed(1)}s`;
    return "Demo lokal · isi GEMINI_API_KEY di .env.local";
  }, [meta]);

  const isLiveResult = meta?.source === "gemini" || meta?.source === "cache";

  function renderSourceLinks(indices: number[]) {
    return indices.flatMap((idx) => {
      const source = dataset.sources?.[idx];
      if (!source) return [];
      return [
        <a
          key={idx}
          href={source.url}
          target="_blank"
          rel="noopener noreferrer"
          title={`${source.title} (${source.domain})`}
          aria-label={`Buka sumber ${idx + 1}: ${source.title}`}
          className="px-1 py-1 text-[#174D3C] underline hover:text-[#1E40AF]"
        >
          [{idx + 1}]
        </a>,
      ];
    });
  }

  /** Says whether a source states this price. Mentioning the product is not enough. */
  function renderPriceProof(item: ProductItem, compact = false) {
    const size = compact ? "text-[9.5px]" : "text-[10.5px]";
    if (item.priceFromUser) {
      return (
        <span
          className={`inline-flex items-center rounded-full border border-[#141B29] bg-[#DCE7F5] text-[#1E3A8A] font-extrabold px-2 py-0.5 ${size}`}
        >
          Harga dari kamu
        </span>
      );
    }
    const staleMonth = describeStalePrice(item.priceDate, item.checkedAt);
    if (!item.checkedAt && !isLiveResult) {
      return meta?.source === "preset" ? (
        <span
          className={`inline-flex items-center rounded-full border border-[#CBD3DF] bg-[#F6F5F0] text-[#4C5667] font-bold px-2 py-0.5 ${size}`}
        >
          Harga contoh
        </span>
      ) : null;
    }

    const priceLinks = renderSourceLinks(item.priceSourceIndices ?? []);
    const mentionLinks = renderSourceLinks(item.citation?.sourceIndices ?? []);
    const linkPill = `inline-flex items-center rounded-full border border-[#141B29] bg-[#DDEBE4] text-[#174D3C] font-extrabold pl-2 pr-1 ${size}`;

    const stalePill = staleMonth && (
      <span
        title="Halaman sumbernya udah lama, jadi harga sekarang bisa beda. Cek di toko dulu ya."
        className={`inline-flex items-center rounded-full border border-[#141B29] bg-[#F3E4B8] text-[#3B2F10] font-extrabold px-2 py-0.5 ${size}`}
      >
        Harga lama, per {staleMonth}
      </span>
    );

    if (priceLinks.length > 0) {
      return (
        <>
        <span
          title="Otti dapet harga ini dari hasil Google yang nunjuk ke halaman ini. Harga di sana bisa udah berubah, jadi cek lagi sebelum bayar."
          className={linkPill}
        >
          <span>Cek harganya di</span>
          {priceLinks}
        </span>
        {stalePill}
        </>
      );
    }
    return (
      <>
        {stalePill}
        <span
          title="Otti gak nemu sumber yang nyebut harga ini. Cek langsung di toko dulu ya."
          className={`inline-flex items-center rounded-full border border-[#141B29] bg-[#F3E4B8] text-[#3B2F10] font-extrabold px-2 py-0.5 ${size}`}
        >
          Harga belum terverifikasi
        </span>
        {mentionLinks.length > 0 && (
          <span
            title="Halaman ini nyebut barangnya, tapi bukan harganya."
            className={linkPill}
          >
            <span>Ada sumber</span>
            {mentionLinks}
          </span>
        )}
      </>
    );
  }

  function renderPrice(item: ProductItem, compact = false) {
    const cost = describeCost(item);
    return (
      <div className="space-y-1 min-w-0">
        <div
          className={`font-extrabold leading-snug text-[#141B29] break-words ${
            compact ? "text-[14px]" : "text-[17px]"
          }`}
        >
          {item.tagPrice}
        </div>
        {showRealCost && (
          <div className={compact ? "text-[11.5px]" : "text-[12.5px]"}>
            <div className="font-bold leading-snug text-[#1E40AF]">
              {cost.label}: {cost.value}
            </div>
            {cost.note && (
              <div className="font-medium leading-snug text-[#4C5667] mt-0.5">
                {cost.note}
              </div>
            )}
          </div>
        )}
        {item.checkedAt && !item.priceFromUser && (
          <div className="text-[11px] font-medium text-[#4C5667]">
            Dicek {formatCheckedAt(item.checkedAt)}
          </div>
        )}
      </div>
    );
  }

  /** A warning next to the name, for people who never scroll down to the panel. */
  function renderBpomPill(item: ProductItem) {
    const { result } = checkBpomList(item.name, dataset.category);
    if (result === "none") return null;
    return (
      <a
        href={`#${SAFE_BUY_PANEL_ID}`}
        className={`inline-flex items-center gap-1 rounded-full border border-[#141B29] px-2 py-0.5 text-[10.5px] font-extrabold ${
          result === "listed"
            ? "bg-[#F3DCE0] text-[#7D2434]"
            : "bg-[#F3E4B8] text-[#3B2F10]"
        }`}
      >
        <AlertTriangle className="w-3 h-3 shrink-0" />
        <span>
          {result === "listed" ? "Ada di daftar temuan BPOM" : "Mirip nama di daftar BPOM"}
        </span>
      </a>
    );
  }

  function renderPriceEditActions(item: ProductItem) {
    const originalPrice = original.items.find((it) => it.id === item.id)?.tagPrice;
    const linkClass =
      "inline-flex items-center gap-1 min-h-[32px] p-0 border-0 bg-transparent text-left text-[12px] font-extrabold text-[#1E40AF] underline cursor-pointer";
    return (
      <div className="flex flex-col items-start">
        {item.priceFromUser && (
          <span className="text-[11.5px] font-medium text-[#4C5667]">
            Dari Otti: {originalPrice}
          </span>
        )}
        <button
          type="button"
          aria-expanded={editingPriceId === item.id}
          onClick={() =>
            setEditingPriceId((prev) => (prev === item.id ? null : item.id))
          }
          className={linkClass}
        >
          <Pencil className="w-3 h-3 shrink-0" />
          {item.priceFromUser ? "Ubah lagi" : "Harga di tokoku beda"}
        </button>
        {item.priceFromUser && (
          <button
            type="button"
            onClick={() => restorePrice(item.id)}
            className={linkClass}
          >
            <RotateCcw className="w-3 h-3 shrink-0" />
            Balikin harga Otti
          </button>
        )}
      </div>
    );
  }

  function restorePrice(itemId: string) {
    setEditingPriceId(null);
    setPriceEdits((prev) =>
      Object.fromEntries(Object.entries(prev).filter(([id]) => id !== itemId))
    );
  }

  function renderPriceEditForm(item: ProductItem) {
    if (editingPriceId !== item.id) return null;
    return (
      <PriceEditForm
        key={item.id}
        productName={item.name}
        isMonthly={isMonthlyPrice(item, dataset.category)}
        initial={priceEdits[item.id]}
        onCancel={() => setEditingPriceId(null)}
        onSave={(edit) => {
          setPriceEdits((prev) => ({ ...prev, [item.id]: edit }));
          setEditingPriceId(null);
        }}
      />
    );
  }

  function renderBudgetFit(item: ProductItem, compact = false) {
    if (activeVibe !== "custom" || !recommendation?.itemBudgetFit) return null;
    const fit = recommendation.itemBudgetFit[item.id];
    if (!fit) return null;
    const style = BUDGET_FIT_STYLE[fit];
    const overBy = recommendation.itemOverBudgetIdr?.[item.id];
    return (
      <span
        className={`inline-block font-extrabold px-2 py-0.5 rounded-full border ${
          compact ? "text-[10px]" : "text-[11px]"
        } ${style.className}`}
      >
        {overBy ? `Lebih ${formatIdr(overBy)}` : style.label}
      </span>
    );
  }

  function renderRealityProof(item: ProductItem) {
    if (!item.realitySourceIndices || !isItemAudited(item)) return null;
    const links = renderSourceLinks(item.realitySourceIndices);
    return (
      <div className="text-[11.5px] leading-[1.4] font-semibold text-[#4C5667]">
        {links.length > 0 ? (
          <>Buktinya di {links}</>
        ) : (
          "Belum nemu bukti langsung, ini penilaian Otti."
        )}
      </div>
    );
  }

  function toggleClaim(item: ProductItem) {
    const opening = !openClaims[item.id];
    setOpenClaims((prev) => ({ ...prev, [item.id]: !prev[item.id] }));
    if (opening && isItemAudited(item)) {
      onOttiReact?.("bs_alert", "Tuh kan, klaim iklannya doang manis!");
    }
  }

  function renderShareField(
    label: string,
    key: "query" | "priority" | "budget",
    maxLength: number
  ) {
    if (!shareDraft) return null;
    return (
      <label className="block space-y-1 text-[12px] font-bold text-[#4C5667]">
        <span>{label}</span>
        <input
          type="text"
          value={shareDraft[key]}
          maxLength={maxLength}
          onChange={(e) =>
            setShareDraft({ ...shareDraft, [key]: e.target.value })
          }
          className={SHARE_INPUT_CLASS}
        />
      </label>
    );
  }

  const shiftY: Record<VibeKey, number> = {
    balanced: 0,
    hemat: 4,
    nyaman: -4,
    awet: -2,
    custom: -3,
  };

  return (
    <section className="space-y-5 sm:space-y-6 fade-in">
      {/* Control Deck */}
      <div data-otti-ledge className="pop-box p-4 sm:p-6 space-y-4 sm:space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 sm:gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="inline-block text-[11.5px] sm:text-[12px] font-extrabold px-2.5 sm:px-3 py-0.5 rounded-full bg-[#DCE7F5] text-[#1E3A8A] border border-[#141B29]">
                {dataset.tag}
              </span>
              {sourceBadgeText && (
                <span className="inline-block font-mono text-[10.5px] sm:text-[11px] font-semibold px-2 sm:px-2.5 py-0.5 rounded-full bg-[#F6F5F0] text-[#4C5667] border border-[#D6DAE2]">
                  {sourceBadgeText}
                </span>
              )}
              {(dataset.sources?.length ?? 0) > 0 && (
                <a
                  href="#sources-panel"
                  className="inline-flex items-center gap-1 text-[11px] sm:text-[11.5px] font-extrabold px-2.5 py-0.5 rounded-full bg-[#DDEBE4] text-[#174D3C] border border-[#141B29] hover:bg-[#CDE2D7] no-underline"
                >
                  <Globe className="w-3 h-3" />
                  <span>{dataset.sources?.length} sumber web</span>
                </a>
              )}
              {!isAuditing && (
                <button
                  type="button"
                  onClick={handleShareClick}
                  aria-expanded={shareDraft !== null}
                  className={`inline-flex items-center gap-1 text-[11px] sm:text-[11.5px] font-extrabold px-2.5 py-0.5 rounded-full border border-[#141B29] cursor-pointer transition-colors ${
                    shareCopied
                      ? "bg-[#DDEBE4] text-[#174D3C]"
                      : "bg-[#F3E4B8] hover:bg-[#EDDA9E] text-[#141B29]"
                  }`}
                >
                  {shareCopied ? (
                    <Check className="w-3 h-3 stroke-[3]" />
                  ) : (
                    <Share2 className="w-3 h-3" />
                  )}
                  <span>
                    {shareCopied
                      ? "Link disalin!"
                      : sharePath
                        ? "Salin link share"
                        : "Bagikan"}
                  </span>
                </button>
              )}
              {!isAuditing && (
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  disabled={isDownloadingPng}
                  className={`inline-flex items-center gap-1 text-[11px] sm:text-[11.5px] font-extrabold px-2.5 py-0.5 rounded-full border border-[#141B29] cursor-pointer transition-colors ${
                    pngSaved
                      ? "bg-[#DDEBE4] text-[#174D3C]"
                      : "bg-white hover:bg-[#DCE7F5] text-[#141B29]"
                  }`}
                >
                  {isDownloadingPng ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : pngSaved ? (
                    <Check className="w-3 h-3 stroke-[3]" />
                  ) : (
                    <Download className="w-3 h-3" />
                  )}
                  <span>
                    {isDownloadingPng
                      ? "Nyiapin PNG..."
                      : pngSaved
                        ? "PNG tersimpan!"
                        : "Simpan PNG"}
                  </span>
                </button>
              )}
            </div>
            {sharePath && (
              <div className="mt-2 inline-flex flex-wrap items-center gap-2 rounded-[10px] border border-[#141B29] bg-[#F6F5F0] px-2.5 py-1 text-[11.5px] font-semibold text-[#141B29] fade-in">
                <span className="font-mono text-[#1E40AF]">{sharePath}</span>
                <a
                  href={sharePath}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-extrabold text-[#141B29] hover:text-[#1E40AF] underline"
                >
                  <span>Buka</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
            {shareError && (
              <div
                role="alert"
                className="mt-2 text-[12px] font-bold text-[#9F3A4C]"
              >
                {shareError}
              </div>
            )}
            {shareDraft && (
              <form
                onSubmit={handleCreateShare}
                className="mt-3 max-w-[560px] rounded-[14px] border-[1.5px] border-[#141B29] bg-[#FAF9F5] p-3.5 sm:p-4 flex flex-col gap-3 fade-in"
              >
                <p className="m-0 text-[13px] leading-[1.5] text-[#4C5667]">
                  <strong className="text-[#141B29]">
                    Cuma ini yang kelihatan di link:
                  </strong>{" "}
                  harga, skor, dan hasil audit gak ikut. Cek dulu, ubah atau
                  kosongin kalau ada yang gak mau kamu bagiin.
                </p>
                {shareSeed.kind === "discover" ? (
                  renderShareField("Yang dicari", "query", SHARE_LIMITS.query)
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {shareDraft.names.map((name, idx) => (
                        <label
                          key={idx}
                          className="block space-y-1 text-[12px] font-bold text-[#4C5667]"
                        >
                          <span>Barang {idx + 1}</span>
                          <input
                            type="text"
                            value={name}
                            maxLength={SHARE_LIMITS.name}
                            onChange={(e) =>
                              setShareDraft({
                                ...shareDraft,
                                names: shareDraft.names.map((n, i) =>
                                  i === idx ? e.target.value : n
                                ),
                              })
                            }
                            className={SHARE_INPUT_CLASS}
                          />
                        </label>
                      ))}
                    </div>
                    {renderShareField(
                      "Yang paling penting (opsional)",
                      "priority",
                      SHARE_LIMITS.priority
                    )}
                  </>
                )}
                {renderShareField(
                  "Max budget (opsional)",
                  "budget",
                  SHARE_LIMITS.budget
                )}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <span className="text-[12px] text-[#647084]">
                    Link berlaku 90 hari
                  </span>
                  <button
                    type="submit"
                    disabled={isSharing}
                    className="btn-pop h-[42px] px-4 text-[13.5px] inline-flex items-center justify-center gap-2"
                  >
                    {isSharing && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{isSharing ? "Bikin link..." : "Bikin link"}</span>
                  </button>
                </div>
              </form>
            )}
            {needsVerdictLabel && (
              <p className="m-0 mt-2 text-[12.5px] font-bold text-[#4C5667]">
                Secara umum, sebelum lihat prioritas kamu:
              </p>
            )}
            <h2 className="text-[20px] sm:text-[28px] font-extrabold leading-[1.2] tracking-tight mt-2 text-[#141B29]">
              {dataset.headline}
            </h2>
            {isAuditing && (
              <div
                className="mt-2.5 inline-flex items-center gap-2.5 rounded-full border-[1.5px] border-[#141B29] bg-[#F3E4B8] px-3.5 py-1.5 text-[12px] sm:text-[12.5px] font-extrabold text-[#141B29] fade-in"
                role="status"
                aria-live="polite"
              >
                <span>Tahap 2/2 · Otti lagi bedah klaim iklan &amp; cek jebakan</span>
                <span className="inline-flex items-center gap-1 pt-0.5">
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 sm:flex gap-1.5 w-full lg:w-auto shrink-0 self-start">
            {(
              [
                { id: "cards", label: "Summary cards", shortLabel: "Cards" },
                { id: "rows", label: "Side-by-side", shortLabel: "Tabel" },
                { id: "map", label: "Sweet spot map", shortLabel: "Map" },
              ] as const
            ).map((tab) => {
              const active = activeView === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveView(tab.id)}
                  className={`px-2.5 sm:px-4 py-2 rounded-full text-[12.5px] sm:text-[13px] font-bold border-[1.5px] border-[#141B29] cursor-pointer transition-colors text-center truncate ${
                    active
                      ? "bg-[#141B29] text-white"
                      : "bg-white text-[#141B29] hover:bg-[#F6F5F0]"
                  }`}
                >
                  <span className="sm:hidden">{tab.shortLabel}</span>
                  <span className="hidden sm:inline">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {auditUnfinished && (
          <div className="rounded-[14px] border-[1.5px] border-[#9F3A4C] bg-[#FBF3F4] px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 fade-in">
            <div className="flex items-start gap-2.5 text-[13px] sm:text-[13.5px] leading-[1.5] text-[#7D2434]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <strong>
                  {dataset.auditStatus === "partial"
                    ? "Auditnya belum lengkap."
                    : "Auditnya gagal."}
                </strong>{" "}
                {dataset.auditStatus === "partial"
                  ? "Ada bagian yang belum sempat Otti bedah."
                  : "Harga & faktanya bisa kamu lihat, tapi klaim iklannya belum dibedah dan skornya masih kasar."}
                {auditError && (
                  <span role="alert" className="block font-bold">
                    {auditError}
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={handleRetryAudit}
              disabled={isRetryingAudit || isAddingContender}
              className="btn-pop h-[42px] px-4 text-[13.5px] inline-flex items-center justify-center gap-2 shrink-0"
            >
              {isRetryingAudit && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{isRetryingAudit ? "Lagi diaudit..." : "Coba audit lagi"}</span>
            </button>
          </div>
        )}

        {editedCount > 0 && (
          <div
            role="status"
            className="rounded-[14px] border-[1.5px] border-[#141B29] bg-[#DCE7F5] px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-[13px] leading-[1.5] text-[#1E3A8A] fade-in"
          >
            <span>
              <strong>{editedCount} harga pakai angka dari kamu.</strong> Peringkat,
              budget, dan peta udah dihitung ulang. Ulasan Otti masih ditulis pakai
              harga awal.
            </span>
            <button
              type="button"
              onClick={() => {
                setPriceEdits({});
                setEditingPriceId(null);
              }}
              className="shrink-0 self-start sm:self-center rounded-full border border-[#141B29] bg-white px-3 py-2 text-[12.5px] font-extrabold text-[#141B29] cursor-pointer"
            >
              Balikin semua
            </button>
          </div>
        )}

        {/* Priority Chips + Real Cost Switch */}
        <div className="pt-3.5 sm:pt-4 border-t-[1.5px] border-[#E2E5EB] flex flex-col md:flex-row md:items-center justify-between gap-3.5 sm:gap-4">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <span className="w-full sm:w-auto text-[12.5px] sm:text-[13px] font-bold text-[#4C5667] sm:mr-1 mb-0.5 sm:mb-0">
              Priority kamu apa?
            </span>
            {VIBE_OPTIONS.map((v) => {
              const active = activeVibe === v.key;
              return (
                <button
                  key={v.key}
                  type="button"
                  disabled={v.key === "hemat" && !hasCostRanking}
                  onClick={() => {
                    setUserPickedVibe(v.key);
                    setCustomPanelOpen(false);
                  }}
                  className={`px-3 sm:px-3.5 py-1.5 rounded-full text-[12.5px] sm:text-[13px] font-bold border-[1.5px] border-[#141B29] cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                    active
                      ? "bg-[#1E40AF] text-white"
                      : "bg-white text-[#141B29] hover:bg-[#F6F5F0]"
                  }`}
                >
                  {v.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setAddPanelOpen(false);
                if (recommendation && activeVibe !== "custom") {
                  setUserPickedVibe("custom");
                  setCustomPanelOpen(false);
                } else {
                  setCustomPanelOpen((prev) => !prev);
                }
              }}
              className={`px-3 sm:px-3.5 py-1.5 rounded-full text-[12.5px] sm:text-[13px] font-extrabold border-[1.5px] border-[#141B29] cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                activeVibe === "custom" || customPanelOpen
                  ? "bg-[#1E40AF] text-white"
                  : "bg-[#F3E4B8] text-[#3B2F10] hover:bg-[#EDDA9E]"
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>
                {recommendation ? "Custom & budget" : "+ Custom & budget"}
              </span>
            </button>
            {dataset.items.length < 4 && onDatasetChange && (
              <button
                type="button"
                disabled={isAuditing || isRetryingAudit}
                onClick={() => {
                  setCustomPanelOpen(false);
                  setAddPanelOpen((prev) => !prev);
                  setAddError(null);
                }}
                className={`px-3 sm:px-3.5 py-1.5 rounded-full text-[12.5px] sm:text-[13px] font-extrabold border-[1.5px] border-[#141B29] cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                  addPanelOpen
                    ? "bg-[#141B29] text-white"
                    : "bg-[#DCE7F5] text-[#1E3A8A] hover:bg-[#C9DCF2]"
                }`}
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.75]" />
                <span>Tambah penantang ({dataset.items.length}/4)</span>
              </button>
            )}
          </div>

          <div className="flex items-center justify-between md:justify-end gap-3 shrink-0 bg-[#FAF9F5] md:bg-transparent border border-[#E2E5EB] md:border-0 rounded-[12px] px-3.5 py-2 md:p-0">
            <span className="text-[12.5px] sm:text-[13px] font-bold text-[#141B29]">
              {showRealCost ? "Tampilin biaya aslinya" : "Harga toko aja"}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={showRealCost}
              aria-label="Toggle hitungan biaya asli"
              onClick={() => setShowRealCost((prev) => !prev)}
              className={`w-12 h-7 rounded-full border-[1.5px] border-[#141B29] p-0.5 flex items-center cursor-pointer transition-colors shrink-0 ${
                showRealCost ? "bg-[#1E40AF]" : "bg-[#CBD5E1]"
              }`}
            >
              <span
                className={`switch-knob w-5 h-5 rounded-full bg-white border border-[#141B29] ${
                  showRealCost ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>
        </div>

        {!hasCostRanking && (
          <p className="m-0 text-[12.5px] sm:text-[13px] leading-[1.5] font-semibold text-[#4C5667]">
            Biayanya belum bisa dibandingkan karena satuannya beda atau datanya
            kurang. Jadi Otti gak nentuin mana yang paling hemat.
          </p>
        )}

        {/* Inline "+ Tambah penantang" Form */}
        {addPanelOpen && dataset.items.length < 4 && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void addContender(newCandidateInput.trim());
            }}
            className="rounded-[14px] border-[1.5px] border-[#141B29] bg-[#FAF9F5] p-3.5 sm:p-4 space-y-3 fade-in"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-[9px] bg-[#DCE7F5] text-[#1E3A8A] border-[1.5px] border-[#141B29] flex items-center justify-center shrink-0">
                  <Plus className="w-4 h-4 stroke-[2.75]" />
                </span>
                <span className="text-[13.5px] sm:text-[14px] font-extrabold text-[#141B29]">
                  Tambah 1 barang lagi tanpa ngulang dari nol
                </span>
              </div>
              <span className="text-[11.5px] sm:text-[12px] text-[#647084]">
                Otti cuma cari data barang baru ini
              </span>
            </div>

            {addError && (
              <div className="rounded-[11px] border-[1.5px] border-[#9F3A4C] bg-[#FBF3F4] px-3.5 py-2 text-[13px] font-bold text-[#7D2434]">
                {addError}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={newCandidateInput}
                onChange={(e) => setNewCandidateInput(e.target.value)}
                placeholder="Ketik nama produk atau tempel URL terbuka (misal: Sony WH-1000XM5)"
                disabled={isAddingContender}
                className="w-full sm:flex-1 h-[44px] rounded-[12px] border-[1.5px] border-[#141B29] bg-white px-3.5 text-[16px] sm:text-[14px] font-semibold text-[#141B29] placeholder:font-normal placeholder-[#8C96A8] outline-none focus:ring-2 focus:ring-[#1E40AF]/25"
              />
              <button
                type="submit"
                disabled={isAddingContender || newCandidateInput.trim().length < 2}
                className="btn-pop h-[44px] px-4 text-[13.5px] inline-flex items-center justify-center gap-2 shrink-0"
              >
                {isAddingContender ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Lagi nyari...</span>
                  </>
                ) : (
                  <span>Masukin ke ring</span>
                )}
              </button>
            </div>
          </form>
        )}

        {/* Smart Clarifier Chips (1-tap verdict sharpening, 0 extra search queries) */}
        {(dataset.clarifierQuestions?.length ?? 0) > 0 &&
          !customPanelOpen &&
          !addPanelOpen && (
          <div className="pt-3 border-t border-[#E2E5EB] flex flex-wrap items-center gap-2">
            <span className="text-[12px] font-bold text-[#4C5667]">
              Biar makin pas, kondisi kamu yang mana?
            </span>
            {dataset.clarifierQuestions!.map((q, qi) => {
              const loadingThis = isRecommending && activeClarifier === q;
              const isPicked =
                activeVibe === "custom" &&
                recommendation?.prioritySummary &&
                customPriorityInput === q;
              return (
                <button
                  key={qi}
                  type="button"
                  disabled={isRecommending}
                  onClick={() => handleClarifierClick(q)}
                  className={`px-3 py-1 rounded-full text-[12px] font-bold border border-[#141B29] cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                    isPicked
                      ? "bg-[#1E40AF] text-white"
                      : "bg-[#F6F5F0] hover:bg-[#F3E4B8] text-[#141B29]"
                  }`}
                >
                  {loadingThis && <Loader2 className="w-3 h-3 animate-spin" />}
                  <span>{q}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Inline Custom Priority & Budget Form */}
        {customPanelOpen && (
          <form
            onSubmit={handleRunRecommendation}
            className="rounded-[14px] border-[1.5px] border-[#141B29] bg-[#FAF9F5] p-3.5 sm:p-4 space-y-3 fade-in"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-[9px] bg-[#DCE7F5] text-[#1E3A8A] border-[1.5px] border-[#141B29] flex items-center justify-center shrink-0">
                  <Sparkles className="w-3.5 h-3.5" />
                </span>
                <span className="text-[13.5px] sm:text-[14px] font-extrabold text-[#141B29]">
                  Cek rekomendasi sesuai kondisi kamu
                </span>
              </div>
              <span className="text-[11.5px] sm:text-[12px] text-[#647084]">
                Gak makan kuota compare utama
              </span>
            </div>

            {recError && (
              <div className="rounded-[11px] border-[1.5px] border-[#9F3A4C] bg-[#FBF3F4] px-3.5 py-2 text-[13px] font-bold text-[#7D2434]">
                {recError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-7 space-y-1">
                <label
                  htmlFor="workspace-priority"
                  className="block text-[12px] font-bold text-[#4C5667]"
                >
                  Ceritain priority kamu
                </label>
                <input
                  id="workspace-priority"
                  type="text"
                  maxLength={300}
                  value={customPriorityInput}
                  onChange={(e) => setCustomPriorityInput(e.target.value)}
                  placeholder="Misal: kulit oily gampang luntur, atau design clean..."
                  className="w-full h-[44px] sm:h-[42px] rounded-[12px] border-[1.5px] border-[#141B29] bg-white px-3.5 text-[16px] sm:text-[13.5px] placeholder-[#8C96A8] outline-none focus:ring-2 focus:ring-[#1E40AF]/25"
                />
              </div>
              <div className="sm:col-span-3 space-y-1">
                <label
                  htmlFor="workspace-budget"
                  className="flex items-center gap-1 text-[12px] font-bold text-[#4C5667]"
                >
                  <Wallet className="w-3.5 h-3.5 text-[#1E40AF]" />
                  <span>Max budget</span>
                </label>
                <input
                  id="workspace-budget"
                  type="text"
                  maxLength={80}
                  value={maxBudgetInput}
                  onChange={(e) => setMaxBudgetInput(e.target.value)}
                  placeholder="Misal: Rp 200rb"
                  className="w-full h-[44px] sm:h-[42px] rounded-[12px] border-[1.5px] border-[#141B29] bg-white px-3.5 text-[16px] sm:text-[13.5px] placeholder-[#8C96A8] outline-none focus:ring-2 focus:ring-[#1E40AF]/25"
                />
              </div>
              <div className="sm:col-span-2 flex items-end">
                <button
                  type="submit"
                  disabled={isRecommending}
                  className="btn-pop w-full h-[44px] sm:h-[42px] px-4 text-[14px] sm:text-[13.5px] inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  {isRecommending ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Cek...</span>
                    </>
                  ) : (
                    <span>Cek dulu</span>
                  )}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* PERSONAL RECOMMENDATION VERDICT CARD */}
      {activeVibe === "custom" && recommendation && (
        <div data-otti-ledge className="pop-box overflow-hidden fade-in">
          <div
            className={`px-4 sm:px-5 py-3 sm:py-3.5 border-b-[1.5px] border-[#141B29] space-y-2 sm:space-y-0 sm:flex sm:flex-wrap sm:items-center sm:justify-between gap-2 ${
              recommendedItem ? "bg-[#F3E4B8]" : "bg-[#F3DCE0]"
            }`}
          >
            <div className="flex items-center justify-between sm:justify-start gap-2">
              <div className="flex items-center gap-2">
                <Image
                  src="/otti-avatar.jpg"
                  alt="Otti"
                  width={26}
                  height={26}
                  className="w-[26px] h-[26px] rounded-[8px] border border-[#141B29] object-cover shrink-0 bg-[#F3E4B8]"
                />
                <span
                  className={`inline-flex items-center gap-1 text-[11px] sm:text-[11.5px] font-extrabold px-2.5 py-0.5 rounded-full border border-[#141B29] ${
                    recommendedItem
                      ? "bg-[#1E40AF] text-white"
                      : "bg-[#9F3A4C] text-white"
                  }`}
                >
                  {recommendedItem ? (
                    <>
                      <Sparkles className="w-3 h-3" />
                      <span>PILIHAN OTTI BUAT KAMU</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3 h-3" />
                      <span>OTTI BILANG: SKIP DULU!</span>
                    </>
                  )}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setCustomPanelOpen((prev) => !prev)}
                className="sm:hidden text-[11.5px] font-extrabold px-2.5 py-1 rounded-full bg-white text-[#141B29] border border-[#141B29] cursor-pointer shrink-0"
              >
                {customPanelOpen ? "Tutup" : "Ubah"}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="text-[12px] sm:text-[12.5px] font-bold text-[#141B29]">
                Priority: {recommendation.prioritySummary}
              </span>
              {recommendation.budgetLabel && (
                <span className="text-[11.5px] sm:text-[12px] font-extrabold px-2.5 py-0.5 rounded-full bg-white border border-[#141B29] text-[#141B29]">
                  Budget: {recommendation.budgetLabel}
                </span>
              )}
            </div>

            <div className="hidden sm:flex items-center gap-2">
              {recLatencyMs !== null && (
                <span className="font-mono text-[11px] font-semibold text-[#4C5667]">
                  {(recLatencyMs / 1000).toFixed(1)}s
                </span>
              )}
              <button
                type="button"
                onClick={() => setCustomPanelOpen((prev) => !prev)}
                className="text-[12px] font-extrabold px-3 py-1 rounded-full bg-white hover:bg-[#FAFBFD] text-[#141B29] border border-[#141B29] cursor-pointer"
              >
                {customPanelOpen ? "Tutup form" : "Ubah priority / budget"}
              </button>
            </div>
          </div>

          <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
            <div className="lg:col-span-8 space-y-3">
              {recommendedItem && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[12.5px] sm:text-[13px] font-extrabold px-3 py-1 rounded-full bg-[#DCE7F5] text-[#1E3A8A] border-[1.5px] border-[#141B29] max-w-full">
                    <span className="truncate">
                      Pilihan terbaik: {recommendedItem.name}
                    </span>
                    <span className="font-mono text-[11.5px] bg-white px-2 py-0.5 rounded-full border border-[#141B29] shrink-0">
                      {getItemScore(recommendedItem)}%
                    </span>
                  </span>
                </div>
              )}

              <h3 className="text-[18px] sm:text-[22px] font-extrabold leading-snug text-[#141B29]">
                {recommendation.headline}
              </h3>

              <div className="space-y-1.5 text-[14px] sm:text-[14.5px] text-[#141B29]">
                {recommendation.reasoning.map((reason, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-[#0F766E] shrink-0 mt-1 stroke-[3]" />
                    <span>{reason}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-4 space-y-2.5 sm:space-y-3">
              {recommendation.budgetVerdict && (
                <div className="rounded-[13px] border-[1.5px] border-[#141B29] bg-[#F6F5F0] p-3.5 text-[13px] sm:text-[13.5px] leading-[1.5] text-[#141B29]">
                  <div className="flex items-center gap-1.5 text-[12px] font-extrabold text-[#1E40AF] mb-1">
                    <Wallet className="w-3.5 h-3.5" />
                    <span>Cek budget kamu</span>
                  </div>
                  <p>{recommendation.budgetVerdict}</p>
                </div>
              )}

              <div className="rounded-[13px] border-[1.5px] border-[#141B29] bg-[#FAF9F5] p-3.5 text-[13px] sm:text-[13.5px] leading-[1.5] text-[#3B4454]">
                <strong className="text-[#141B29]">Pesan bawel Otti:</strong>{" "}
                {recommendation.tradeoffNote}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 1: SUMMARY CARDS */}
      {activeView === "cards" && (
        <>
          {dataset.variantWarning && (
            <div className="rounded-[14px] border-[1.5px] border-[#141B29] bg-[#F3E4B8] px-3.5 py-2.5 flex items-start gap-2.5 text-[12.5px] sm:text-[13.5px] leading-[1.45] text-[#3B2F10]">
              <AlertTriangle className="w-4 h-4 text-[#9F3A4C] shrink-0 mt-0.5" />
              <div>
                <strong className="text-[#141B29]">Awas beda varian:</strong>{" "}
                {dataset.variantWarning}
              </div>
            </div>
          )}

          {/* Mobile (<md): Row-Aligned 2-Column Side-by-Side VS Cards (Zero horizontal scroll!) */}
          {mobileLeft && mobileRight && (
            <div data-otti-ledge className="md:hidden pop-box overflow-hidden">
              {ranked.length > 2 && (
                <div className="px-3.5 py-2 bg-[#FAF9F5] border-b border-[#E2E5EB] flex items-center justify-between gap-2 text-[11.5px] font-bold text-[#4C5667]">
                  <span>Pilih 2 barang buat diadu kiri vs kanan</span>
                  <span className="font-mono text-[11px] font-extrabold text-[#1E40AF] shrink-0">
                    {ranked.length} opsi
                  </span>
                </div>
              )}

              {/* Contender Header Band */}
              <div className="relative grid grid-cols-2 divide-x-[1.5px] divide-[#141B29] border-b-[1.5px] border-[#141B29]">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 z-10 w-6 h-6 rounded-full bg-[#141B29] text-white text-[9.5px] font-black flex items-center justify-center border border-white"
                >
                  VS
                </span>
                {mobilePairItems.map(({ item: it, rankIdx }, colIdx) => {
                  const badge = getRankBadge(it, rankIdx);
                  const score = getItemScore(it);
                  const side = colIdx === 0 ? "left" : "right";
                  return (
                    <div
                      key={`${side}-${it.id}`}
                      style={{ background: getAdaptiveSwatch(it.swatch) }}
                      className={`p-3 space-y-2 ${
                        colIdx === 0 ? "pr-3.5" : "pl-3.5"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border border-[#141B29] truncate ${
                            badge.isTop
                              ? "bg-[#1E40AF] text-white"
                              : "bg-white text-[#141B29]"
                          }`}
                        >
                          {badge.short}
                        </span>
                        <span className="font-mono text-[11px] font-bold bg-white border border-[#141B29] px-1.5 py-0.5 rounded-full shrink-0">
                          {score}%
                        </span>
                      </div>

                      {ranked.length > 2 ? (
                        <button
                          type="button"
                          aria-label={`Pilih produk ${
                            side === "left" ? "kiri" : "kanan"
                          }`}
                          onClick={() => setPickerSide(side)}
                          className="relative w-full min-h-[44px] rounded-[11px] border-[1.5px] border-[#141B29] bg-white hover:bg-[#FAFBFD] shadow-[0_2px_0_#141B29] active:translate-y-[1px] active:shadow-none px-2.5 py-1.5 pr-6 flex items-center text-left cursor-pointer transition-transform"
                        >
                          <span className="text-[12.5px] font-extrabold text-[#141B29] leading-tight line-clamp-2">
                            {it.name}
                          </span>
                          <ChevronDown className="w-3.5 h-3.5 text-[#141B29] shrink-0 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </button>
                      ) : (
                        <h3 className="text-[14.5px] font-extrabold leading-snug text-[#141B29]">
                          {it.name}
                        </h3>
                      )}
                      {it.variantAssumed && (
                        <div className="text-[10.5px] font-semibold text-[#141B29]/75 leading-tight line-clamp-2">
                          Patokan: {it.variantAssumed}
                        </div>
                      )}
                      {renderBpomPill(it)}
                    </div>
                  );
                })}
              </div>

              {/* Band 1: Real Cost / Price */}
              <div className="px-3 py-1.5 bg-[#F0F5FC] border-b border-[#D6E2F3] text-[10.5px] font-extrabold uppercase tracking-wider text-[#1E3A8A]">
                Harga toko
              </div>
              <div className="grid grid-cols-2 divide-x-[1.5px] divide-[#E2E5EB] border-b border-[#E2E5EB] bg-[#F8FBFF]">
                {mobilePairItems.map(({ item: it }, colIdx) => (
                  <div key={`price-${colIdx}-${it.id}`} className="p-3 space-y-1.5 min-w-0">
                    {renderPrice(it, true)}
                    <div className="flex flex-wrap items-center gap-1">
                      {renderPriceProof(it, true)}
                      {renderBudgetFit(it, true)}
                    </div>
                    {renderPriceEditActions(it)}
                  </div>
                ))}
              </div>
              {mobilePairItems.some(({ item: it }) => it.id === editingPriceId) && (
                <div className="p-3 border-b border-[#E2E5EB] bg-[#F8FBFF]">
                  {mobilePairItems.map(({ item: it }) => renderPriceEditForm(it))}
                </div>
              )}

              {/* Band 2: Honest Summary */}
              <div className="px-3 py-1.5 bg-[#FAF9F5] border-b border-[#E2E5EB] text-[10.5px] font-extrabold uppercase tracking-wider text-[#647084]">
                Kata Otti
              </div>
              <div className="grid grid-cols-2 divide-x-[1.5px] divide-[#E2E5EB] border-b border-[#E2E5EB] bg-white">
                {mobilePairItems.map(({ item: it }, colIdx) => (
                  <p
                    key={`vibe-${colIdx}-${it.id}`}
                    className="p-3 text-[12.5px] leading-[1.5] text-[#3B4454] m-0"
                  >
                    {it.vibeLine}
                  </p>
                ))}
              </div>

              {/* Band 3: Kelebihan Nyata */}
              <div className="px-3 py-1.5 bg-[#FAF9F5] border-b border-[#E2E5EB] text-[10.5px] font-extrabold uppercase tracking-wider text-[#0F766E]">
                Yang bikin oke
              </div>
              <div className="grid grid-cols-2 divide-x-[1.5px] divide-[#E2E5EB] border-b border-[#E2E5EB] bg-white">
                {mobilePairItems.map(({ item: it }, colIdx) => (
                  <div
                    key={`good-${colIdx}-${it.id}`}
                    className="p-3 space-y-1.5 text-[12px] leading-[1.45] text-[#141B29]"
                  >
                    {it.good.map((g, gi) => (
                      <div key={gi} className="flex items-start gap-1.5">
                        <Check className="w-3.5 h-3.5 text-[#0F766E] shrink-0 mt-0.5 stroke-[3]" />
                        <span>{g}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>

              {/* Band 4: Overclaim vs Realita */}
              <div className="px-3 py-1.5 bg-[#FAF9F5] border-b border-[#E2E5EB] text-[10.5px] font-extrabold uppercase tracking-wider text-[#1E40AF]">
                Iklan vs aslinya
              </div>
              <div className="grid grid-cols-2 divide-x-[1.5px] divide-[#E2E5EB] border-b border-[#E2E5EB] bg-white">
                {mobilePairItems.map(({ item: it }, colIdx) => {
                  const isOpen = !!openClaims[it.id];
                  return (
                    <div key={`claim-${colIdx}-${it.id}`} className="flex flex-col">
                    <button
                      type="button"
                      onClick={() => toggleClaim(it)}
                      className="p-3 grow text-left bg-transparent hover:bg-[#F6F5F0] border-0 cursor-pointer flex flex-col justify-between gap-1.5"
                    >
                      <div className="space-y-1">
                        <div
                          className={`text-[12px] leading-[1.45] text-[#4C5667] ${
                            isOpen && isItemAudited(it) ? "line-through" : ""
                          }`}
                        >
                          {it.claim}
                        </div>
                        {isOpen && (
                          <div className="text-[12px] leading-[1.45] font-semibold text-[#141B29]">
                            {it.reality}
                          </div>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-extrabold text-[#1E40AF]">
                        {isOpen ? (
                          <>
                            Tutup <ChevronUp className="w-3 h-3" />
                          </>
                        ) : (
                          <>
                            {isAuditing ? "Lagi dibedah..." : "Bongkar"}{" "}
                            <ChevronDown className="w-3 h-3" />
                          </>
                        )}
                      </span>
                    </button>
                    {isOpen && (
                      <div className="px-3 pb-3">{renderRealityProof(it)}</div>
                    )}
                    </div>
                  );
                })}
              </div>

              {mobilePairItems.some(({ item: it }) => it.checks) && (
                <div className="grid grid-cols-2 items-start gap-2 p-2 border-b border-[#E2E5EB] bg-white">
                  {mobilePairItems.map(({ item: it }, colIdx) => (
                    <ScoreReasons
                      key={`score-${colIdx}-${it.id}`}
                      item={it}
                      category={dataset.category}
                      hasCostRanking={hasCostRanking}
                    />
                  ))}
                </div>
              )}

              {/* Band 5: Heads Up / Minus */}
              <div className="px-3 py-1.5 bg-[#F3E4B8] border-b border-[#141B29]/20 text-[10.5px] font-extrabold uppercase tracking-wider text-[#3B2F10]">
                Awas, minusnya
              </div>
              <div className="grid grid-cols-2 divide-x-[1.5px] divide-[#141B29]/20 bg-[#FBF3DA]">
                {mobilePairItems.map(({ item: it }, colIdx) => (
                  <div
                    key={`minus-${colIdx}-${it.id}`}
                    className="p-3 space-y-2 text-[12px] leading-[1.45] text-[#3B2F10]"
                  >
                    <div>{it.minus}</div>
                    {it.longTermIssues && (
                      <div className="pt-2 border-t border-[#141B29]/15 text-[11.5px] leading-[1.4]">
                        <strong className="text-[#141B29]">
                          Setelah 3–6 bulan:
                        </strong>{" "}
                        {it.longTermIssues}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Desktop (>=md): Full Multi-Column Summary Cards */}
          <div className="hidden md:grid md:grid-cols-3 gap-5 items-stretch">
          {ranked.map((it, idx) => {
            const isOpen = !!openClaims[it.id];
            const badge = getRankBadge(it, idx);
            const score = getItemScore(it);

            return (
              <article
                key={it.id}
                data-otti-ledge
                className={`pop-box pop-lift p-4 sm:p-5 flex flex-col justify-between gap-3.5 sm:gap-4 ${
                  badge.isTop ? "pop-box-winner" : ""
                }`}
              >
                <div className="space-y-3.5 sm:space-y-4">
                  <div
                    className="h-16 sm:h-20 rounded-[13px] sm:rounded-[14px] border-[1.5px] border-[#141B29] p-3 sm:p-3.5 flex items-start justify-between gap-2"
                    style={{ background: getAdaptiveSwatch(it.swatch) }}
                  >
                    <span
                      className={`text-[11px] sm:text-[11.5px] font-extrabold px-2.5 sm:px-3 py-0.5 rounded-full border border-[#141B29] ${
                        badge.isTop
                          ? "bg-[#1E40AF] text-white"
                          : "bg-white text-[#141B29]"
                      }`}
                    >
                      {badge.long}
                    </span>
                    <span className="font-mono text-[12px] font-bold bg-white border border-[#141B29] px-2.5 py-0.5 rounded-full shrink-0">
                      {score}%
                    </span>
                  </div>

                  <div>
                    <h3 className="text-[18.5px] sm:text-[20px] font-extrabold leading-snug text-[#141B29]">
                      {it.name}
                    </h3>
                    {it.variantAssumed && (
                      <div className="text-[12px] font-semibold text-[#647084] mt-0.5">
                        Patokan: {it.variantAssumed}
                      </div>
                    )}
                    <div className="mt-1.5 empty:hidden">{renderBpomPill(it)}</div>
                    <div className="mt-2 pt-2 border-t border-[#E2E5EB] space-y-2">
                      <div>
                        <div className="text-[12px] font-semibold text-[#4C5667]">
                          Harga toko
                        </div>
                        {renderPrice(it)}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {renderPriceProof(it)}
                        {renderBudgetFit(it)}
                      </div>
                      {renderPriceEditActions(it)}
                      {renderPriceEditForm(it)}
                    </div>
                  </div>

                  <p className="text-[14.5px] leading-[1.6] text-[#3B4454]">
                    {it.vibeLine}
                  </p>

                  <div className="space-y-1.5 text-[14px] text-[#141B29]">
                    {it.good.map((g, gi) => (
                      <div key={gi} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-[#0F766E] shrink-0 mt-1 stroke-[3]" />
                        <span>{g}</span>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleClaim(it)}
                    className="w-full text-left rounded-[13px] border-[1.5px] border-[#141B29] bg-[#F6F5F0] hover:bg-[#DCE7F5]/40 p-3 cursor-pointer transition-colors"
                  >
                    <div className="flex justify-between items-center text-[12px] font-extrabold text-[#1E40AF]">
                      <span>
                        {isOpen
                          ? "Aslinya kata Otti:"
                          : "Iklan vs aslinya"}
                      </span>
                      <span className="inline-flex items-center gap-0.5">
                        {isOpen ? (
                          <>
                            Tutup <ChevronUp className="w-3.5 h-3.5" />
                          </>
                        ) : (
                          <>
                            {isAuditing ? "Lagi dibedah..." : "Bongkar"}{" "}
                            <ChevronDown className="w-3.5 h-3.5" />
                          </>
                        )}
                      </span>
                    </div>
                    <div
                      className={`text-[13.5px] text-[#4C5667] mt-1 ${
                        isOpen && isItemAudited(it) ? "line-through" : ""
                      }`}
                    >
                      {it.claim}
                    </div>
                    {isOpen && (
                      <div className="text-[13.5px] text-[#141B29] font-semibold mt-1.5">
                        {it.reality}
                      </div>
                    )}
                  </button>
                  {isOpen && renderRealityProof(it)}
                  <ScoreReasons
                    item={it}
                    category={dataset.category}
                    hasCostRanking={hasCostRanking}
                  />
                </div>

                <div className="bg-[#F3E4B8] border-[1.5px] border-[#141B29] rounded-[13px] p-3.5 space-y-2 text-[13.5px] leading-[1.5] text-[#3B2F10]">
                  <div>
                    <strong>Awas, minusnya:</strong> {it.minus}
                  </div>
                  {it.longTermIssues && (
                    <div className="pt-2 border-t border-[#141B29]/20 text-[12.5px] leading-[1.45]">
                      <strong className="text-[#141B29]">
                        Setelah 3–6 bulan:
                      </strong>{" "}
                      {it.longTermIssues}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
          </div>

          {/* Wildcard Banner: Only shown when all contenders are overpriced/weak for the tier */}
          {dataset.sleeperPick && (
            <div
              data-otti-ledge
              className="pop-box overflow-hidden bg-white"
            >
              <div className="px-4 sm:px-5 py-2.5 bg-[#DCE7F5] border-b-[1.5px] border-[#141B29] flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-[11.5px] font-extrabold px-2.5 py-0.5 rounded-full bg-[#1E40AF] text-white border border-[#141B29]">
                  <Sparkles className="w-3 h-3" />
                  WILDCARD OTTI · OPSI LEBIH WARAS
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[12px] font-extrabold text-[#141B29] bg-white px-2.5 py-0.5 rounded-full border border-[#141B29]">
                    {dataset.sleeperPick.approxPrice}
                  </span>
                  <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-[#F3E4B8] text-[#3B2F10] border border-[#141B29]">
                    Belum dicek harganya
                  </span>
                </div>
              </div>
              <div className="p-4 sm:p-5 space-y-1.5">
                <div className="text-[16px] sm:text-[17.5px] font-extrabold text-[#141B29]">
                  {dataset.sleeperPick.name}
                </div>
                <p className="text-[13.5px] sm:text-[14px] leading-[1.55] text-[#3B4454] m-0">
                  {dataset.sleeperPick.whyBetter}
                </p>
                {dataset.sleeperPick.tradeoff && (
                  <p className="text-[12.5px] leading-[1.45] text-[#647084] m-0 pt-1">
                    <strong className="text-[#141B29]">Catatan jujur:</strong>{" "}
                    {dataset.sleeperPick.tradeoff}
                  </p>
                )}
                {dataset.items.length < 4 && onDatasetChange && (
                  <div className="pt-2 space-y-2">
                    <button
                      type="button"
                      disabled={isAddingContender || isRetryingAudit}
                      onClick={() =>
                        addContender(dataset.sleeperPick!.name, true)
                      }
                      className="btn-pop h-[42px] px-4 text-[13.5px] inline-flex items-center justify-center gap-2"
                    >
                      {isAddingContender ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <ArrowLeftRight className="w-4 h-4" />
                      )}
                      <span>
                        {isAddingContender ? "Lagi nyari..." : "Adu sekarang"}
                      </span>
                    </button>
                    {addError && !addPanelOpen && (
                      <p
                        role="alert"
                        className="m-0 text-[13px] font-bold text-[#9F3A4C]"
                      >
                        {addError}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* VIEW 2: SIDE-BY-SIDE (2-Column Left-vs-Right VS Table on Mobile, Full Table on Desktop) */}
      {activeView === "rows" && (
        <div data-otti-ledge className="pop-box p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
            <div className="text-[16px] sm:text-[17px] font-extrabold">
              Head-to-head breakdown
            </div>
            <label className="inline-flex items-center gap-2 text-[12.5px] sm:text-[13.5px] font-bold cursor-pointer bg-[#F3E4B8] border-[1.5px] border-[#141B29] px-3 sm:px-3.5 py-1.5 rounded-full select-none">
              <input
                type="checkbox"
                checked={onlyDiff}
                onChange={(e) => setOnlyDiff(e.target.checked)}
                className="accent-[#1E40AF] w-4 h-4"
              />
              <span>Show bedanya aja</span>
            </label>
          </div>

          {/* Mobile (<sm): True Left-vs-Right 2-Column Comparison Table (Zero horizontal scroll!) */}
          {mobileLeft && mobileRight && (
            <div className="sm:hidden rounded-[14px] border-[1.5px] border-[#141B29] overflow-hidden">
              {/* Sticky-style 2-Column Contender Header */}
              <div className="relative grid grid-cols-2 divide-x-[1.5px] divide-[#141B29] border-b-[1.5px] border-[#141B29]">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 top-2.5 -translate-x-1/2 z-10 w-6 h-6 rounded-full bg-[#141B29] text-white text-[9.5px] font-black flex items-center justify-center border border-white"
                >
                  VS
                </span>
                {mobilePairItems.map(({ item: it, rankIdx }, colIdx) => {
                  const badge = getRankBadge(it, rankIdx);
                  const side = colIdx === 0 ? "left" : "right";
                  return (
                    <div
                      key={`tbl-head-${side}-${it.id}`}
                      style={{ background: getAdaptiveSwatch(it.swatch) }}
                      className={`p-2.5 space-y-2 ${
                        colIdx === 0 ? "pr-4" : "pl-4"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`text-[9.5px] font-extrabold px-1.5 py-0.5 rounded-full border border-[#141B29] ${
                            badge.isTop
                              ? "bg-[#1E40AF] text-white"
                              : "bg-white text-[#141B29]"
                          }`}
                        >
                          {badge.short}
                        </span>
                        <span className="font-mono text-[10.5px] font-bold bg-white border border-[#141B29] px-1.5 py-0.5 rounded-full">
                          {getItemScore(it)}%
                        </span>
                      </div>
                      {ranked.length > 2 ? (
                        <button
                          type="button"
                          aria-label={`Pilih produk tabel ${
                            side === "left" ? "kiri" : "kanan"
                          }`}
                          onClick={() => setPickerSide(side)}
                          className="relative w-full min-h-[42px] rounded-[10px] border-[1.5px] border-[#141B29] bg-white hover:bg-[#FAFBFD] shadow-[0_2px_0_#141B29] active:translate-y-[1px] active:shadow-none px-2 py-1.5 pr-6 flex items-center text-left cursor-pointer transition-transform"
                        >
                          <span className="text-[12px] font-extrabold text-[#141B29] leading-tight line-clamp-2">
                            {it.name}
                          </span>
                          <ChevronDown className="w-3.5 h-3.5 text-[#141B29] shrink-0 absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </button>
                      ) : (
                        <div className="text-[13px] font-extrabold text-[#141B29] leading-snug">
                          {it.name}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Row 0: Real Cost / Harga Etalase */}
              <div className="px-3 py-1.5 bg-[#F0F5FC] border-b border-[#D6E2F3] text-[10.5px] font-extrabold uppercase tracking-wider text-[#1E3A8A]">
                Harga toko
              </div>
              <div className="grid grid-cols-2 divide-x-[1.5px] divide-[#D6E2F3] border-b border-[#E2E5EB] bg-[#F8FBFF]">
                {mobilePairItems.map(({ item: it }, colIdx) => (
                  <div
                    key={`tbl-cost-${colIdx}-${it.id}`}
                    className="p-3 min-w-0"
                  >
                    {renderPrice(it, true)}
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {renderPriceProof(it, true)}
                    </div>
                  </div>
                ))}
              </div>

              {/* Dynamic Aspect Rows */}
              {mobileVisibleRowLabels.map((r, rIdx) => (
                <div key={r.key}>
                  <div className="px-3 py-1.5 bg-[#FAF9F5] border-b border-[#E2E5EB] text-[10.5px] font-extrabold uppercase tracking-wider text-[#4C5667]">
                    {r.label}
                  </div>
                  <div
                    className={`grid grid-cols-2 divide-x-[1.5px] divide-[#E2E5EB] bg-white ${
                      rIdx < mobileVisibleRowLabels.length - 1
                        ? "border-b border-[#E2E5EB]"
                        : ""
                    }`}
                  >
                    {mobilePairItems.map(({ item: it }, colIdx) => (
                      <div
                        key={`tbl-${r.key}-${colIdx}-${it.id}`}
                        className="p-3 text-[12.5px] leading-[1.45] text-[#141B29]"
                      >
                        {it.rows[r.key] ?? "—"}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Desktop / Tablet: Full Side-by-Side Table */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[600px]">
              <thead>
                <tr className="border-b-[1.5px] border-[#141B29] text-[13px] text-[#4C5667]">
                  <th className="py-3 pr-4 w-[22%]">Aspect</th>
                  {ranked.map((it, idx) => {
                    const badge = getRankBadge(it, idx);
                    return (
                      <th
                        key={it.id}
                        className="py-3 px-3 text-[#141B29] font-extrabold"
                      >
                        {(badge.isTop || tied.includes(it)) && (
                          <span className="text-[11px] font-extrabold text-[#1E40AF] block">
                            {badge.long}
                          </span>
                        )}
                        {it.name}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E5EB] text-[14px]">
                <tr className="bg-[#F0F5FC]">
                  <td className="py-3.5 pr-4 font-bold">Harga toko</td>
                  {ranked.map((it) => (
                    <td
                      key={it.id}
                      className="py-3.5 px-3 align-top"
                    >
                      {renderPrice(it, true)}
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {renderPriceProof(it, true)}
                      </div>
                    </td>
                  ))}
                </tr>
                {visibleRowLabels.map((r) => (
                  <tr key={r.key}>
                    <td className="py-3.5 pr-4 font-bold text-[#4C5667]">
                      {r.label}
                    </td>
                    {ranked.map((it) => (
                      <td key={it.id} className="py-3.5 px-3 text-[#141B29]">
                        {it.rows[r.key] ?? "—"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 3: SWEET SPOT 2D MAP */}
      {activeView === "map" && activeMapItem && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
          <div className="lg:col-span-7 pop-box p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-1 text-[12.5px] sm:text-[13px] font-bold">
              <span>Tap produknya buat lihat spill</span>
              <span className="text-[#1E40AF]">Kanan atas = sweet spot</span>
            </div>
            <div className="relative w-full h-[290px] sm:h-[350px] bg-[#F6F5F0] border-[1.5px] border-[#141B29] rounded-[14px] overflow-hidden">
              <div className="absolute left-1/2 top-4 bottom-4 w-[1.5px] bg-[#D6DAE2]" />
              <div className="absolute top-1/2 left-4 right-4 h-[1.5px] bg-[#D6DAE2]" />

              <span className="absolute top-2.5 left-2.5 text-[10px] sm:text-[11px] font-bold bg-white px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full border border-[#141B29]">
                Pricey tapi bagus
              </span>
              <span className="absolute top-2.5 right-2.5 text-[10px] sm:text-[11px] font-extrabold bg-[#DDEBE4] text-[#174D3C] px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full border border-[#141B29]">
                Worth to buy
              </span>
              <span className="absolute bottom-7 sm:bottom-3 left-2.5 text-[10px] sm:text-[11px] font-bold bg-[#F3DCE0] text-[#7D2434] px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full border border-[#141B29]">
                Skip dulu deh
              </span>
              <span className="absolute bottom-7 sm:bottom-3 right-2.5 text-[10px] sm:text-[11px] font-bold bg-[#DCE7F5] text-[#1E3A8A] px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full border border-[#141B29]">
                Budget pick
              </span>
              <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 text-[10.5px] sm:text-[11px] font-bold text-[#647084] pointer-events-none whitespace-nowrap">
                {hasCostRanking
                  ? "Lebih ramah dompet →"
                  : "Posisi harga belum bisa dihitung"}
              </span>

              {ranked.map((it, idx) => {
                const isSel = it.id === activeMapItem.id;
                const xPos = Math.max(22, Math.min(78, it.coords.x));
                const yPos = Math.max(
                  22,
                  Math.min(74, it.coords.y + (idx === 0 ? -4 : shiftY[activeVibe]))
                );
                const shortPrice = it.tagPrice.split(" ").slice(0, 2).join(" ");
                return (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => setSelectedMapId(it.id)}
                    aria-label={it.name}
                    className="dot-node flex flex-col items-center"
                    style={{
                      left: `${xPos}%`,
                      top: `${yPos}%`,
                      zIndex: isSel ? 15 : 10,
                    }}
                  >
                    {/* Mobile: compact numbered pin (zero overlap/clipping) */}
                    <span
                      className={`sm:hidden w-9 h-9 rounded-full text-[13px] font-extrabold border-[1.5px] border-[#141B29] shadow-[0_2px_0_#141B29] flex items-center justify-center ${
                        isSel
                          ? "bg-[#1E40AF] text-white scale-110"
                          : "bg-white text-[#141B29]"
                      }`}
                    >
                      #{idx + 1}
                    </span>

                    {/* Desktop/Tablet: full product pill + short price */}
                    <span
                      className={`hidden sm:inline-block px-3.5 py-1.5 rounded-full text-[13px] font-extrabold border-[1.5px] border-[#141B29] shadow-[0_2px_0_#141B29] max-w-[195px] truncate ${
                        isSel
                          ? "bg-[#1E40AF] text-white"
                          : "bg-white text-[#141B29]"
                      }`}
                    >
                      {it.name}
                    </span>
                    <span className="hidden sm:inline-block text-[11px] font-bold text-[#4C5667] bg-white px-1.5 rounded mt-1 whitespace-nowrap">
                      {shortPrice}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Mobile Quick Item Switcher / Legend below map */}
            <div className="flex sm:hidden flex-wrap gap-1.5 pt-1">
              {ranked.map((it, idx) => {
                const isSel = it.id === activeMapItem.id;
                return (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => setSelectedMapId(it.id)}
                    className={`px-3 py-1.5 rounded-full text-[12px] font-bold border-[1.5px] border-[#141B29] cursor-pointer inline-flex items-center gap-1.5 max-w-full ${
                      isSel
                        ? "bg-[#1E40AF] text-white"
                        : "bg-white text-[#141B29]"
                    }`}
                  >
                    <span
                      className={`font-mono text-[11px] font-extrabold ${
                        isSel ? "text-[#DCE7F5]" : "text-[#1E40AF]"
                      }`}
                    >
                      #{idx + 1}
                    </span>
                    <span className="truncate">{it.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <aside className="lg:col-span-5 pop-box p-4 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-3.5 sm:space-y-4">
              <div
                className="rounded-[13px] sm:rounded-[14px] border-[1.5px] border-[#141B29] p-3.5 sm:p-4 flex justify-between items-center gap-2"
                style={{ background: getAdaptiveSwatch(activeMapItem.swatch) }}
              >
                <span className="text-[12.5px] sm:text-[13px] font-extrabold">
                  Match {getItemScore(activeMapItem)}%
                </span>
                <span className="text-[13.5px] sm:text-[14px] font-extrabold text-right">
                  {activeMapItem.tagPrice}
                </span>
              </div>
              <div>
                <h3 className="text-[19px] sm:text-[22px] font-extrabold leading-snug">
                  {activeMapItem.name}
                </h3>
                <p className="text-[14px] sm:text-[15px] text-[#3B4454] mt-1.5 leading-[1.6]">
                  {activeMapItem.vibeLine}
                </p>
              </div>
              <div className="space-y-2 text-[13.5px] sm:text-[14px]">
                {activeMapItem.good.map((g, gi) => (
                  <div key={gi} className="flex gap-2">
                    <Check className="w-4 h-4 text-[#0F766E] shrink-0 mt-1 stroke-[3]" />
                    <span>{g}</span>
                  </div>
                ))}
              </div>
              <div className="bg-[#F3E4B8] border-[1.5px] border-[#141B29] rounded-[13px] p-3.5 text-[13px] sm:text-[13.5px] text-[#3B2F10]">
                <strong>Heads up:</strong> {activeMapItem.minus}
              </div>
            </div>
            <div className="text-[12px] sm:text-[12.5px] font-bold text-[#647084] pt-3 border-t border-[#E2E5EB]">
              Tap item lain di map buat bandingin langsung.
            </div>
          </aside>
        </div>
      )}

      <SafeBuyPanel items={dataset.items} category={dataset.category} />

      {/* BOUNDED FOLLOW-UP Q&A ("Tanya Lanjutan ke Otti", max 3 turns, 0 search queries) */}
      <div data-otti-ledge className="pop-box overflow-hidden bg-white">
        <button
          type="button"
          onClick={() => setAskOpen((prev) => !prev)}
          className="w-full px-5 sm:px-6 py-4 bg-[#FAF9F5] hover:bg-[#F3E4B8]/40 border-0 cursor-pointer flex items-center justify-between gap-3 text-left transition-colors"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-[10px] bg-[#DCE7F5] border-[1.5px] border-[#141B29] text-[#1E40AF] flex items-center justify-center shrink-0">
              <MessageCircle className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-[15px] sm:text-[16px] font-extrabold text-[#141B29]">
                Tanya lanjutan ke Otti
              </div>
              <div className="text-[12px] sm:text-[12.5px] text-[#4C5667]">
                Masih bingung soal skenario spesifikmu? Tanya langsung dari data di atas ({remainingTurns}/3 sisa).
              </div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-[12px] font-extrabold text-[#1E40AF] shrink-0">
            {askOpen ? (
              <>
                Tutup <ChevronUp className="w-4 h-4" />
              </>
            ) : (
              <>
                Tanya <ChevronDown className="w-4 h-4" />
              </>
            )}
          </span>
        </button>

        {askOpen && (
          <div className="p-5 sm:p-6 border-t-[1.5px] border-[#141B29] space-y-4 fade-in">
            {(askHistory.length > 0 || pendingQuestion) && (
              <div className="space-y-3" aria-live="polite">
                {askHistory.map((turn, ti) => {
                  const pickedItem = turn.suggestedPickId
                    ? dataset.items.find((it) => it.id === turn.suggestedPickId)
                    : null;
                  const isTypingThisTurn =
                    turn.role === "otti" && typingState?.turnIndex === ti;
                  const displayText = isTypingThisTurn
                    ? turn.text.slice(0, typingState.visibleChars)
                    : turn.text;
                  return (
                    <div
                      key={ti}
                      className={`flex fade-in ${
                        turn.role === "user" ? "justify-end" : "justify-start"
                      }`}
                    >
                      <div
                        className={`max-w-[92%] sm:max-w-[82%] rounded-[14px] border-[1.5px] border-[#141B29] px-3.5 py-2.5 text-[13.5px] leading-[1.55] space-y-1.5 ${
                          turn.role === "user"
                            ? "bg-[#1E40AF] text-white font-semibold"
                            : "bg-[#F6F5F0] text-[#141B29]"
                        }`}
                      >
                        <div>
                          {displayText}
                          {isTypingThisTurn && (
                            <span
                              className="typing-caret"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                        {pickedItem && !isTypingThisTurn && (
                          <div className="pt-1 fade-in">
                            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-[#DDEBE4] text-[#174D3C] border border-[#141B29]">
                              <Check className="w-3 h-3 stroke-[3]" />
                              Cocok buat kasus ini: {pickedItem.name}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {pendingQuestion && (
                  <>
                    <div className="flex justify-end fade-in">
                      <div className="max-w-[92%] sm:max-w-[82%] rounded-[14px] border-[1.5px] border-[#141B29] px-3.5 py-2.5 text-[13.5px] leading-[1.55] bg-[#1E40AF] text-white font-semibold">
                        {pendingQuestion}
                      </div>
                    </div>
                    <div className="flex justify-start fade-in">
                      <div
                        className="inline-flex items-center gap-2.5 rounded-[14px] border-[1.5px] border-[#141B29] bg-[#F6F5F0] px-3.5 py-2.5 text-[12.5px] font-bold text-[#4C5667]"
                        role="status"
                        aria-label="Otti sedang mengetik jawaban"
                      >
                        <span>Otti lagi mikir</span>
                        <span className="inline-flex items-center gap-1 pt-0.5">
                          <span className="typing-dot" />
                          <span className="typing-dot" />
                          <span className="typing-dot" />
                        </span>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {askError && (
              <div className="rounded-[11px] border-[1.5px] border-[#9F3A4C] bg-[#FBF3F4] px-3.5 py-2 text-[13px] font-bold text-[#7D2434]">
                {askError}
              </div>
            )}

            {remainingTurns > 0 ? (
              <form
                onSubmit={handleAskFollowUp}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <input
                  type="text"
                  value={askInput}
                  onChange={(e) => setAskInput(e.target.value)}
                  placeholder="Misal: Kalau dipakai harian outdoor / buat pemula lebih aman yang mana?"
                  disabled={isAsking}
                  className="w-full sm:flex-1 h-[44px] rounded-[12px] border-[1.5px] border-[#141B29] bg-[#F6F5F0] focus:bg-white px-3.5 text-[16px] sm:text-[14px] font-semibold text-[#141B29] placeholder:font-normal placeholder-[#8C96A8] outline-none focus:ring-2 focus:ring-[#1E40AF]/25"
                />
                <button
                  type="submit"
                  disabled={isAsking || askInput.trim().length < 3}
                  className="btn-pop h-[44px] px-4 text-[13.5px] inline-flex items-center justify-center gap-2 shrink-0"
                >
                  {isAsking ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Mikir...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>Tanya Otti ({remainingTurns})</span>
                    </>
                  )}
                </button>
              </form>
            ) : (
              <div className="text-[12.5px] font-bold text-[#4C5667] bg-[#F6F5F0] border border-[#141B29]/25 rounded-[11px] px-3.5 py-2.5 text-center">
                Batas 3 pertanyaan lanjutan buat perbandingan ini udah habis — klik &ldquo;+ Baru&rdquo; di atas kalau mau cek barang lain ya!
              </div>
            )}
          </div>
        )}
      </div>

      {/* WEB SOURCES PANEL */}
      <div
        id="sources-panel"
        data-otti-ledge
        className="pop-box p-4 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-[1.5px] border-[#E2E5EB] pb-3.5">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-[10px] bg-[#DDEBE4] text-[#174D3C] border-[1.5px] border-[#141B29] flex items-center justify-center shrink-0">
              <Globe className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-[16px] font-extrabold text-[#141B29]">
                Bukti yang Otti nemu
              </h3>
              <p className="text-[12.5px] text-[#4C5667]">
                {(dataset.sources?.length ?? 0) > 0
                  ? "Ini halaman web yang Otti temuin lewat Google Search. Harganya bisa berubah, jadi cek lagi di sana sebelum checkout ya."
                  : meta?.source === "preset"
                    ? "Preset contoh ini udah Otti pilihin biar gratis 0 kuota. Coba masukin barang sendiri biar Otti cariin bukti web aslinya!"
                    : "Hasil diambil dari pengetahuan model + input kamu (aktifkan ENABLE_SEARCH_GROUNDING=true untuk tautan Google Search live)."}
              </p>
            </div>
          </div>
          {(dataset.sources?.length ?? 0) > 0 && (
            <span className="text-[12px] font-extrabold px-3 py-1 rounded-full bg-[#DDEBE4] text-[#174D3C] border border-[#141B29]">
              {dataset.sources?.length} sumber web
            </span>
          )}
        </div>

        {(dataset.sources?.length ?? 0) > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {dataset.sources!.map((src, idx) => (
              <a
                key={`${src.url}-${idx}`}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group rounded-[13px] border-[1.5px] border-[#141B29] bg-[#F6F5F0] hover:bg-[#DCE7F5]/45 p-3.5 flex flex-col justify-between gap-2 transition-colors no-underline"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[13.5px] font-bold text-[#141B29] group-hover:text-[#1E40AF] line-clamp-2 leading-snug">
                    {src.title}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-[#647084] group-hover:text-[#1E40AF] shrink-0 mt-0.5" />
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="font-mono text-[11px] font-semibold text-[#4C5667] truncate">
                    {src.domain}
                  </span>
                  <span className="font-mono text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-white border border-[#D6DAE2] text-[#141B29]">
                    [{idx + 1}]
                  </span>
                </div>
              </a>
            ))}
          </div>
        )}

        {(dataset.searchQueries?.length ?? 0) > 0 && (
          <div className="pt-2 flex flex-wrap items-center gap-2 text-[12px]">
            <span className="inline-flex items-center gap-1 font-bold text-[#4C5667]">
              <Search className="w-3.5 h-3.5" />
              Kueri Google yang dijalankan:
            </span>
            {dataset.searchQueries!.map((q, qi) => (
              <span
                key={qi}
                className="px-2.5 py-0.5 rounded-full bg-[#F6F5F0] border border-[#D6DAE2] text-[#141B29] font-medium"
              >
                &ldquo;{q}&rdquo;
              </span>
            ))}
          </div>
        )}
      </div>

      {/* CUSTOM POP-BENTO BOTTOM SHEET PICKER (Portaled to document.body so fixed is always viewport-anchored) */}
      {pickerSide &&
        mobileLeft &&
        mobileRight &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-50 bg-[#141B29]/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={`Pilih produk sisi ${
              pickerSide === "left" ? "kiri" : "kanan"
            }`}
            onClick={() => setPickerSide(null)}
          >
            <div
              className="w-full max-w-[440px] bg-[#F6F5F0] border-t-[1.5px] sm:border-[1.5px] border-[#141B29] rounded-t-[24px] sm:rounded-[20px] shadow-[0_-6px_28px_rgba(20,27,41,0.22)] overflow-hidden fade-in"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Mobile grab bar */}
              <div className="sm:hidden pt-2.5 pb-1 flex justify-center bg-white">
                <span className="w-10 h-1 rounded-full bg-[#CBD5E1]" />
              </div>

              {/* Header */}
              <div className="px-5 py-3.5 bg-white border-b-[1.5px] border-[#141B29] flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#1E40AF]">
                    Adu kiri vs kanan
                  </div>
                  <h3 className="text-[17px] font-extrabold text-[#141B29] leading-tight mt-0.5">
                    Pilih produk sisi {pickerSide === "left" ? "kiri" : "kanan"}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPickerSide(null)}
                  aria-label="Tutup pilihan"
                  className="w-8 h-8 rounded-full bg-[#F3E4B8] hover:bg-[#EDDA9E] border-[1.5px] border-[#141B29] flex items-center justify-center cursor-pointer text-[#141B29] shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Option Cards */}
              <div className="p-4 pb-6 space-y-2.5 max-h-[65vh] overflow-y-auto">
                {ranked.map((opt, oi) => {
                  const activeId =
                    pickerSide === "left" ? mobileLeft.id : mobileRight.id;
                  const otherId =
                    pickerSide === "left" ? mobileRight.id : mobileLeft.id;
                  const isSelected = opt.id === activeId;
                  const isOnOtherSide = opt.id === otherId;
                  const optScore = getItemScore(opt);

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        handleSelectMobileSide(pickerSide, opt.id);
                        setPickerSide(null);
                      }}
                      className={`w-full rounded-[15px] border-[1.5px] border-[#141B29] p-3.5 text-left cursor-pointer transition-all flex items-center justify-between gap-3 ${
                        isSelected
                          ? "bg-[#EFF4FC] ring-2 ring-[#1E40AF] shadow-[0_2px_0_#141B29]"
                          : "bg-white hover:bg-[#FAFBFD] shadow-[0_2px_0_#141B29] active:translate-y-[1px]"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          style={{ background: getAdaptiveSwatch(opt.swatch) }}
                          className="w-10 h-10 rounded-[11px] border-[1.5px] border-[#141B29] font-extrabold text-[13px] text-[#141B29] flex items-center justify-center shrink-0"
                        >
                          #{oi + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[14.5px] font-extrabold text-[#141B29] leading-snug">
                            {opt.name}
                          </div>
                          <div className="text-[12.5px] font-semibold text-[#4C5667] mt-0.5 truncate">
                            {opt.tagPrice}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span className="font-mono text-[11.5px] font-extrabold px-2 py-0.5 rounded-full bg-[#F6F5F0] border border-[#141B29] text-[#141B29]">
                          {optScore}%
                        </span>
                        {isSelected && (
                          <span className="inline-flex items-center gap-1 text-[10.5px] font-extrabold px-2 py-0.5 rounded-full bg-[#1E40AF] text-white">
                            <Check className="w-3 h-3 stroke-[3]" />
                            Dipilih
                          </span>
                        )}
                        {isOnOtherSide && (
                          <span className="inline-flex items-center gap-1 text-[10.5px] font-extrabold px-2 py-0.5 rounded-full bg-[#F3E4B8] border border-[#141B29] text-[#3B2F10]">
                            <ArrowLeftRight className="w-2.5 h-2.5" />
                            Tukar sisi
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}
