"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  ImagePlus,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Wallet,
  X,
} from "lucide-react";
import { ComparisonWorkspace, type ShareSeed } from "./ComparisonWorkspace";
import {
  OttiPetOverlay,
  type OttiReactionEvent,
} from "./OttiPetOverlay";
import { ThemeToggle } from "./ThemeToggle";
import { VipModal } from "./VipModal";
import { PRESET_CARDS, PRESET_DATASETS, type PresetKey } from "@/lib/presets";
import { fitScreenshotSize } from "@/lib/screenshot-size";
import { parsePrefillHash } from "@/lib/share-card";
import { getAdaptiveSwatch } from "@/lib/swatch";
import { settleAudit } from "@/lib/tco";
import { APP_VERSION } from "@/lib/version";
import type {
  CompareMeta,
  CompareResponse,
  ComparisonDataset,
  InputMode,
  QuotaStatus,
  UploadedImage,
} from "@/lib/schema";

const OPAQUE_SHORTLINK_RE =
  /https?:\/\/(?:(?:id\.)?shp\.ee|s\.shopee\.co\.id|v[tm]\.tiktok\.com|s\.lazada\.co\.id|(?:www\.|m\.)?shopee\.co\.id\/product\/)/i;

type Stage = "input" | "loading" | "result";
type AppMode = "compare" | "discover";

const DISCOVER_EXAMPLES = [
  {
    badge: "Setup",
    badgeBg: "#1E40AF",
    cardBg: "#EEF3FA",
    title: "Keyboard tactile clean",
    subtitle: "Switch tactile/clicky · max 1.5 jt",
    query: "Keyboard gaming switch tactile atau clicky",
    priority: "Yang designnya clean dan enak dipakai kerja maupun main",
    budget: "Rp 1.5 juta",
  },
  {
    badge: "Audio",
    badgeBg: "#0F766E",
    cardBg: "#EDF5F1",
    title: "Earbuds ANC harian",
    subtitle: "Buat kerja & commute · max 600rb",
    query: "TWS earbuds dengan Active Noise Cancelling",
    priority: "Nyaman dipakai lama, mic jelas buat meeting online",
    budget: "Rp 600rb",
  },
  {
    badge: "Daily",
    badgeBg: "#9F3A4C",
    cardBg: "#FBF3F4",
    title: "Sunscreen kulit oily",
    subtitle: "Ringan & gak whitecast · max 120rb",
    query: "Sunscreen harian untuk kulit berminyak dan gampang jerawatan",
    priority: "Cepat meresap, gak perih di mata, aman dipakai di bawah makeup",
    budget: "Rp 120rb",
  },
] as const;

const DEFAULT_QUOTA: QuotaStatus = {
  remaining: 2,
  limit: 2,
  globalRemaining: 30,
  globalLimit: 30,
  isVip: false,
  storageBackend: "memory",
};

const JPEG_QUALITIES = [0.82, 0.7, 0.55];
const MAX_TOTAL_BASE64_BYTES = 3_800_000; // safely below Vercel's 4.5 MB body cap
const TARGET_IMAGE_BASE64_BYTES = MAX_TOTAL_BASE64_BYTES / 4;

function readRawFileAsBase64(file: File): Promise<UploadedImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      resolve({
        name: file.name,
        mimeType: file.type || "image/png",
        base64,
      });
    };
    reader.onerror = () => reject(new Error("Gagal membaca file gambar"));
    reader.readAsDataURL(file);
  });
}

async function compressImageToBase64(file: File): Promise<UploadedImage> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return readRawFileAsBase64(file);
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Gagal memuat gambar"));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      return readRawFileAsBase64(file);
    }

    const { width: dstW, height: dstH, scaled } = fitScreenshotSize(srcW, srcH);

    const canvas = document.createElement("canvas");
    canvas.width = dstW;
    canvas.height = dstH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return readRawFileAsBase64(file);
    }

    // White backdrop avoids black transparent regions when converting PNG -> JPEG
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, dstW, dstH);
    ctx.drawImage(img, 0, 0, dstW, dstH);

    let compressedBase64 = "";
    for (const quality of JPEG_QUALITIES) {
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      // Browsers return "data:," when the canvas cannot be encoded
      if (!dataUrl.startsWith("data:image/jpeg")) {
        return readRawFileAsBase64(file);
      }
      compressedBase64 = dataUrl.split(",")[1];
      if (compressedBase64.length <= TARGET_IMAGE_BASE64_BYTES) break;
    }

    // Only adopt compressed JPEG if it actually saves space or image was resized
    const rawFallback = await readRawFileAsBase64(file);
    if (compressedBase64.length < rawFallback.base64.length || scaled) {
      return {
        name: file.name,
        mimeType: "image/jpeg",
        base64: compressedBase64,
      };
    }
    return rawFallback;
  } catch {
    return readRawFileAsBase64(file);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function CekDuluApp() {
  const [appMode, setAppMode] = useState<AppMode>("compare");
  const [stage, setStage] = useState<Stage>("input");
  const [inputMode, setInputMode] = useState<InputMode>("name");
  const [slots, setSlots] = useState<string[]>(["", ""]);
  const [activePreset, setActivePreset] = useState<PresetKey | null>(null);
  const [pastedText, setPastedText] = useState("");
  const [uploadedImages, setUploadedImages] = useState<UploadedImage[]>([]);
  // Latest list for handlers that resume after `await`, when state may be stale
  const uploadedImagesRef = useRef<UploadedImage[]>([]);
  const [encodingCount, setEncodingCount] = useState(0);
  const [discoverQuery, setDiscoverQuery] = useState("");
  const [customPriority, setCustomPriority] = useState("");
  const [maxBudget, setMaxBudget] = useState("");
  const [mobilePrefOpen, setMobilePrefOpen] = useState(false);

  const hasOpaqueShortlink =
    (inputMode === "name" && slots.some((s) => OPAQUE_SHORTLINK_RE.test(s))) ||
    (inputMode === "paste" && OPAQUE_SHORTLINK_RE.test(pastedText));

  const [dataset, setDataset] = useState<ComparisonDataset | null>(null);
  const [meta, setMeta] = useState<CompareMeta | null>(null);
  const [compareRunId, setCompareRunId] = useState(0);
  const [shareSeed, setShareSeed] = useState<ShareSeed>({
    kind: "compare",
    names: [],
    query: "",
  });
  // A slow earlier request must not overwrite or close the audit of a newer one
  const requestIdRef = useRef(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadStep, setLoadStep] = useState<1 | 2 | 3>(1);
  const [streamStageLabel, setStreamStageLabel] = useState<string | null>(null);
  const [isAuditing, setIsAuditing] = useState(false);

  const [quota, setQuota] = useState<QuotaStatus>(DEFAULT_QUOTA);
  const [vipCode, setVipCode] = useState<string | null>(null);
  const [vipModalOpen, setVipModalOpen] = useState(false);
  const [ottiEnabled, setOttiEnabled] = useState(true);
  const [ottiReaction, setOttiReaction] = useState<OttiReactionEvent | null>(
    null
  );

  function triggerOttiReaction(tag: "bs_alert" | "celebrate", bubble?: string) {
    setOttiReaction({ id: Date.now() + Math.random(), tag, bubble });
  }

  // Sync live quota & saved VIP code on mount
  useEffect(() => {
    const savedVip =
      typeof window !== "undefined"
        ? window.sessionStorage.getItem("cekdulu_vip")
        : null;

    const url = savedVip
      ? `/api/quota?vip=${encodeURIComponent(savedVip)}`
      : "/api/quota";
    fetch(url)
      .then((r) => r.json())
      .then((json: { quota?: QuotaStatus }) => {
        if (savedVip && json.quota?.isVip) {
          setVipCode(savedVip);
        } else if (savedVip && json.quota) {
          // Every reload with a dead code would count as a failed attempt
          window.sessionStorage.removeItem("cekdulu_vip");
        }
        if (json.quota) setQuota(json.quota);
      })
      .catch(() => {
        // keep default silently
      });
  }, []);

  // Fill the form from a share link's "Adu versi kamu". Never starts the AI by itself,
  // because that would spend the visitor's quota without asking.
  useEffect(() => {
    function applyPrefill() {
      const card = parsePrefillHash(window.location.hash);
      if (!card) return;
      window.history.replaceState(null, "", window.location.pathname);
      setStage("input");
      setErrorMsg(null);
      setCustomPriority(card.priority ?? "");
      setMaxBudget(card.budget ?? "");
      if (card.kind === "discover") {
        setAppMode("discover");
        setDiscoverQuery(card.query ?? "");
      } else {
        setAppMode("compare");
        setInputMode("name");
        setActivePreset(null);
        setSlots(card.names);
      }
    }

    const timer = window.setTimeout(applyPrefill, 0);
    window.addEventListener("hashchange", applyPrefill);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("hashchange", applyPrefill);
    };
  }, []);

  function handleSlotChange(idx: number, value: string) {
    setSlots((prev) => prev.map((v, i) => (i === idx ? value : v)));
    setActivePreset(null);
    setErrorMsg(null);
  }

  function handleAddSlot() {
    if (slots.length >= 4) return;
    setSlots((prev) => [...prev, ""]);
    setActivePreset(null);
  }

  function handleRemoveSlot(idx: number) {
    if (slots.length <= 2) return;
    setSlots((prev) => prev.filter((_, i) => i !== idx));
    setActivePreset(null);
  }

  function handlePickPreset(key: PresetKey) {
    setActivePreset(key);
    setInputMode("name");
    setSlots([...(PRESET_DATASETS[key].slots ?? ["", ""])]);
    setErrorMsg(null);
  }

  function updateUploadedImages(next: UploadedImage[]) {
    uploadedImagesRef.current = next;
    setUploadedImages(next);
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.target;
    const remaining = Math.max(0, 4 - uploadedImages.length);
    const files = Array.from(input.files ?? []).slice(0, remaining);
    input.value = "";
    if (!files.length) return;
    setEncodingCount((n) => n + 1);
    try {
      const encoded = await Promise.all(files.map(compressImageToBase64));
      const candidateList = [...uploadedImagesRef.current, ...encoded].slice(
        0,
        4
      );
      const totalChars = candidateList.reduce(
        (sum, img) => sum + img.base64.length,
        0
      );
      if (totalChars > MAX_TOTAL_BASE64_BYTES) {
        setErrorMsg(
          "Total ukuran screenshot terlalu besar (> 3,8 MB). Hapus salah satu atau pakai gambar dengan resolusi lebih kecil ya."
        );
        return;
      }
      updateUploadedImages(candidateList);
      setActivePreset(null);
      setErrorMsg(null);
    } catch {
      setErrorMsg("Gagal baca file gambar, coba pilih screenshot PNG/JPG lain ya.");
    } finally {
      setEncodingCount((n) => n - 1);
    }
  }

  async function handleCompare() {
    setErrorMsg(null);

    // If user clicks Compare on empty slots, auto-select Cushion preset for instant magic
    let presetToUse = activePreset;
    if (
      !presetToUse &&
      inputMode === "name" &&
      slots.every((s) => s.trim() === "")
    ) {
      presetToUse = "cushion";
      setActivePreset("cushion");
      setSlots([...(PRESET_DATASETS.cushion.slots ?? ["", ""])]);
    }

    const requestId = ++requestIdRef.current;
    const isStale = () => requestIdRef.current !== requestId;

    setShareSeed({
      kind: "compare",
      names: presetToUse
        ? [...(PRESET_DATASETS[presetToUse].slots ?? [])]
        : inputMode === "name"
          ? slots.map((s) => s.trim()).filter(Boolean)
          : [],
      query: "",
    });
    setStage("loading");
    setLoadStep(1);
    setIsAuditing(false);
    setStreamStageLabel("Mengecek link & nyiapin perbandingan...");

    let receivedFacts = false;
    let receivedError = false;
    let receivedAudit = false;

    // Facts arrived but the audit never did: say so instead of "lagi dibedah" forever
    const closeUnfinishedAudit = () => {
      setIsAuditing(false);
      setDataset((prev) => prev && settleAudit(prev, false));
      triggerOttiReaction("bs_alert", "Auditnya gagal nih, coba lagi ya!");
    };

    try {
      const payload = {
        mode: inputMode,
        presetKey: presetToUse ?? undefined,
        items: inputMode === "name" ? slots : undefined,
        pastedText: inputMode === "paste" ? pastedText : undefined,
        images: inputMode === "photo" ? uploadedImages : undefined,
        customPriority: customPriority.trim() || undefined,
        maxBudget: maxBudget.trim() || undefined,
        vipCode: vipCode ?? undefined,
      };

      const res = await fetch("/api/compare/stream", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(vipCode ? { "x-vip-code": vipCode } : {}),
        },
        body: JSON.stringify(payload),
      });

      if (isStale()) return;

      const contentType = res.headers.get("content-type") ?? "";
      if (!res.ok || !contentType.includes("text/event-stream")) {
        let json: (Partial<CompareResponse> & {
          error?: string;
          quota?: QuotaStatus;
        }) = {};
        if (contentType.includes("application/json")) {
          try {
            json = (await res.json()) as typeof json;
          } catch {
            // non-JSON body handled below
          }
        }
        if (json.quota) setQuota(json.quota);
        setStage("input");
        if (res.status === 413) {
          setErrorMsg(
            "Ukuran gambar terlalu besar untuk server (maks ~4 MB total). Coba kurangi jumlah screenshot atau potong gambarnya dulu ya."
          );
        } else {
          setErrorMsg(json.error || "Gagal memproses perbandingan.");
        }
        if (res.status === 422) {
          triggerOttiReaction(
            "bs_alert",
            "Link pendek dikunci nih, lempar screenshot aja!"
          );
        }
        if (res.status === 429) {
          setVipModalOpen(true);
        }
        return;
      }

      if (!res.body) {
        throw new Error("Stream body unavailable");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const handleSseEvent = (eventName: string, rawData: string) => {
        if (!rawData) return;
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(rawData) as Record<string, unknown>;
        } catch {
          return;
        }

        if (eventName === "stage") {
          const st = String(parsed.stage ?? "");
          const label =
            typeof parsed.label === "string" ? parsed.label : null;
          if (label) setStreamStageLabel(label);
          if (st === "researching") setLoadStep(2);
          if (st === "auditing") setLoadStep(3);
          return;
        }

        if (eventName === "facts_ready") {
          const payloadData = parsed as unknown as CompareResponse;
          receivedFacts = true;
          setDataset(payloadData.dataset);
          setMeta(payloadData.meta);
          if (payloadData.meta?.quota) setQuota(payloadData.meta.quota);
          setCompareRunId((n) => n + 1);
          setIsAuditing(true);
          setStage("result");
          return;
        }

        if (eventName === "audit_ready") {
          const payloadData = parsed as unknown as CompareResponse;
          receivedAudit = true;
          setDataset(payloadData.dataset);
          setMeta(payloadData.meta);
          if (payloadData.meta?.quota) setQuota(payloadData.meta.quota);
          setIsAuditing(false);
          if (!receivedFacts) {
            setCompareRunId((n) => n + 1);
            setStage("result");
          }
          const { auditStatus } = payloadData.dataset;
          if (auditStatus && auditStatus !== "done") {
            triggerOttiReaction(
              "bs_alert",
              "Auditnya belum beres, coba audit lagi ya!"
            );
          } else if (payloadData.dataset.recommendation) {
            if (payloadData.dataset.recommendation.recommendedItemId === null) {
              triggerOttiReaction(
                "bs_alert",
                "Skip dulu, gak ada yang masuk budget!"
              );
            } else {
              triggerOttiReaction("celebrate", "Ketemu pilihan Otti buat kamu!");
            }
          } else if (payloadData.dataset.sleeperPick) {
            triggerOttiReaction(
              "bs_alert",
              "Eh ada opsi Wildcard yang jauh lebih waras!"
            );
          } else if (receivedFacts) {
            triggerOttiReaction("celebrate", "Audit selesai — klaim iklan udah dibedah!");
          }
          return;
        }

        if (eventName === "error") {
          const msg =
            typeof parsed.error === "string"
              ? parsed.error
              : "Gagal memproses perbandingan.";
          if (parsed.quota && typeof parsed.quota === "object") {
            setQuota(parsed.quota as QuotaStatus);
          }
          setIsAuditing(false);
          if (!receivedFacts) {
            receivedError = true;
            setStage("input");
            setErrorMsg(msg);
          }
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (isStale()) {
          void reader.cancel();
          return;
        }
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundary = buffer.indexOf("\n\n");
        while (boundary !== -1) {
          const rawBlock = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);

          let eventName = "message";
          const dataLines: string[] = [];
          for (const line of rawBlock.split(/\r?\n/)) {
            if (line.startsWith("event:")) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith("data:")) {
              dataLines.push(line.slice(5).trim());
            }
          }
          handleSseEvent(eventName, dataLines.join("\n"));
          boundary = buffer.indexOf("\n\n");
        }
      }

      if (receivedFacts && !receivedAudit) {
        closeUnfinishedAudit();
      } else if (!receivedAudit && !receivedError) {
        setStage("input");
        setErrorMsg("Koneksi ke server terputus sebelum data siap. Coba lagi ya.");
      }
    } catch {
      if (isStale() || receivedAudit) return;
      if (receivedFacts) {
        closeUnfinishedAudit();
      } else {
        setStage("input");
        setErrorMsg("Koneksi ke server lagi bermasalah. Coba lagi sebentar ya.");
      }
    } finally {
      if (!isStale()) setStreamStageLabel(null);
    }
  }

  async function handleDiscover() {
    setErrorMsg(null);
    const trimmedQuery = discoverQuery.trim();
    if (trimmedQuery.length < 3) {
      setErrorMsg(
        "Ceritain dulu barang atau layanan apa yang lagi kamu cari ya."
      );
      return;
    }

    const requestId = ++requestIdRef.current;
    setShareSeed({ kind: "discover", names: [], query: trimmedQuery });
    setStage("loading");
    setLoadStep(1);

    const t1 = window.setTimeout(() => setLoadStep(2), 450);
    const t2 = window.setTimeout(() => setLoadStep(3), 1000);

    try {
      const payload = {
        query: trimmedQuery,
        customPriority: customPriority.trim() || undefined,
        maxBudget: maxBudget.trim() || undefined,
        vipCode: vipCode ?? undefined,
      };

      const minDelay = new Promise((r) => window.setTimeout(r, 980));
      const fetchPromise = fetch("/api/discover", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(vipCode ? { "x-vip-code": vipCode } : {}),
        },
        body: JSON.stringify(payload),
      });

      const [res] = await Promise.all([fetchPromise, minDelay]);
      const json = (await res.json()) as CompareResponse & {
        error?: string;
        quota?: QuotaStatus;
      };
      if (requestIdRef.current !== requestId) return;

      if (json.quota) setQuota(json.quota);

      if (!res.ok) {
        setStage("input");
        setErrorMsg(json.error || "Gagal nyariin rekomendasi barang.");
        if (res.status === 429) {
          setVipModalOpen(true);
        }
        return;
      }

      setDataset(json.dataset);
      setMeta(json.meta);
      setQuota(json.meta.quota);
      setCompareRunId((n) => n + 1);
      setStage("result");
      if (json.dataset.recommendation?.recommendedItemId === null) {
        triggerOttiReaction("bs_alert", "Skip dulu, belum ada yang cocok!");
      } else {
        triggerOttiReaction("celebrate", "Nih barang beneran yang Otti cariin!");
      }
    } catch {
      if (requestIdRef.current !== requestId) return;
      setStage("input");
      setErrorMsg("Koneksi ke server lagi bermasalah. Coba lagi sebentar ya.");
    } finally {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    }
  }

  function handleSwitchMode(nextMode: AppMode) {
    setAppMode(nextMode);
    setStage("input");
    setIsAuditing(false);
    setStreamStageLabel(null);
    setErrorMsg(null);
  }

  function handleReset() {
    setStage("input");
    setIsAuditing(false);
    setStreamStageLabel(null);
    setErrorMsg(null);
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Sticky Header */}
      <header className="sticky top-0 z-30 bg-[#F6F5F0]/95 backdrop-blur-sm border-b-[1.5px] border-[#141B29]">
        <div className="max-w-[1120px] mx-auto px-4 sm:px-5 h-[58px] sm:h-[66px] flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-5 min-w-0">
            <button
              type="button"
              onClick={handleReset}
              className="flex items-center gap-2 sm:gap-2.5 bg-transparent border-0 cursor-pointer p-0 shrink-0"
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
            </button>

            {/* Primary 2-Menu Navigation (Desktop) */}
            <nav
              aria-label="Menu utama"
              className="hidden md:flex items-center gap-1.5 bg-white border-[1.5px] border-[#141B29] rounded-full p-1 shadow-[0_2px_0_#141B29]"
            >
              <button
                type="button"
                onClick={() => handleSwitchMode("compare")}
                className={`px-3.5 py-1.5 rounded-full text-[13px] font-extrabold cursor-pointer transition-colors inline-flex items-center gap-1.5 border-0 ${
                  appMode === "compare"
                    ? "bg-[#141B29] text-white"
                    : "bg-transparent text-[#4C5667] hover:text-[#141B29]"
                }`}
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>Bandingin barang</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode("discover")}
                className={`px-3.5 py-1.5 rounded-full text-[13px] font-extrabold cursor-pointer transition-colors inline-flex items-center gap-1.5 border-0 ${
                  appMode === "discover"
                    ? "bg-[#1E40AF] text-white"
                    : "bg-transparent text-[#4C5667] hover:text-[#141B29]"
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Cariin rekomendasi</span>
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <ThemeToggle />

            <button
              type="button"
              onClick={() => setVipModalOpen(true)}
              className="text-[12px] sm:text-[13px] font-bold px-2.5 sm:px-3.5 py-1.5 rounded-full bg-white border-[1.5px] border-[#141B29] shadow-[0_2px_0_#141B29] cursor-pointer flex items-center gap-1.5 sm:gap-2 hover:bg-[#FAFBFD] whitespace-nowrap"
            >
              <span
                className={`w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full border border-[#141B29] shrink-0 ${
                  quota.isVip || quota.remaining > 0
                    ? "bg-[#0F766E]"
                    : "bg-[#9F3A4C]"
                }`}
              />
              <span className="sm:hidden">
                {quota.isVip ? "VIP" : `${quota.remaining}× free`}
              </span>
              <span className="hidden sm:inline">
                {quota.isVip
                  ? "VIP Pass active"
                  : `Sisa ${quota.remaining}× free check`}
              </span>
            </button>

            {stage === "result" && (
              <button
                type="button"
                onClick={handleReset}
                className="pill-ochre-cta text-[12px] sm:text-[13px] font-extrabold px-3 sm:px-4 py-1.5 rounded-full bg-[#F3E4B8] border-[1.5px] border-[#141B29] shadow-[0_2px_0_#141B29] cursor-pointer hover:bg-[#EDDA9E] whitespace-nowrap"
              >
                <span className="sm:hidden">+ Baru</span>
                <span className="hidden sm:inline">
                  {appMode === "discover" ? "+ Cari lagi" : "+ Compare lain"}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile Segmented 2-Menu Bar */}
        <div className="md:hidden border-t border-[#E2E5EB] px-4 py-2 bg-[#F6F5F0]">
          <nav
            aria-label="Menu utama mobile"
            className="grid grid-cols-2 gap-1 bg-white border-[1.5px] border-[#141B29] rounded-full p-1 shadow-[0_2px_0_#141B29]"
          >
            <button
              type="button"
              onClick={() => handleSwitchMode("compare")}
              className={`py-1.5 px-2.5 rounded-full text-[12.5px] font-extrabold border-0 cursor-pointer inline-flex items-center justify-center gap-1.5 transition-colors ${
                appMode === "compare"
                  ? "bg-[#141B29] text-white"
                  : "bg-transparent text-[#4C5667]"
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Bandingin</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode("discover")}
              className={`py-1.5 px-2.5 rounded-full text-[12.5px] font-extrabold border-0 cursor-pointer inline-flex items-center justify-center gap-1.5 transition-colors ${
                appMode === "discover"
                  ? "bg-[#1E40AF] text-white"
                  : "bg-transparent text-[#4C5667]"
              }`}
            >
              <Compass className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Cariin rekomendasi</span>
            </button>
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-[1120px] w-full mx-auto px-4 sm:px-5 py-6 sm:py-11">
        {/* STAGE 1: INPUT COMPOSER */}
        {stage === "input" && (
          <section className="max-w-[820px] mx-auto space-y-6 sm:space-y-8 fade-in">
            <div className="text-center space-y-3 sm:space-y-3.5 px-1">
              <div className="inline-flex items-center gap-2 pl-1.5 pr-3.5 py-1 rounded-full bg-white border-[1.5px] border-[#141B29] shadow-[0_2px_0_#141B29]">
                <Image
                  src="/otti-avatar.jpg"
                  alt="Otti si berang-berang teliti"
                  width={26}
                  height={26}
                  className="w-[26px] h-[26px] rounded-full border border-[#141B29] object-cover bg-[#F3E4B8]"
                />
                <span className="text-[12px] sm:text-[12.5px] font-extrabold text-[#141B29]">
                  Otti · Kecil-kecil anti-ketipu iklan
                </span>
              </div>
              <h1 className="text-[26px] sm:text-[46px] font-extrabold leading-[1.12] sm:leading-[1.06] tracking-[-0.03em] text-[#141B29]">
                {appMode === "compare"
                  ? "Eits, tahan dulu! Biar Otti cek-cek dulu sebelum kamu checkout."
                  : "Lagi nyari barang tapi bingung? Sini Otti bantuin pilih yang beneran oke."}
              </h1>
              <p className="text-[14.5px] sm:text-[16px] leading-[1.55] sm:leading-[1.6] text-[#4C5667] max-w-[58ch] mx-auto">
                {appMode === "compare"
                  ? "Masukin 2–4 barang incaran kamu. Biar Otti yang bongkar hitungan aslinya, bedanya di mana, plus mana iklan yang cuma modal manis doang."
                  : "Bilang aja lagi butuh apa & budget-nya berapa. Otti cariin 3–4 barang beneran yang paling masuk akal—no gimmick, lengkap sama buktinya."}
              </p>
            </div>

            {errorMsg && (
              <div className="pop-box pop-box-error px-4 py-3 text-[13.5px] sm:text-[14px] font-bold text-[#7D2434]">
                {errorMsg}
              </div>
            )}

            {/* MENU 2: DISCOVER / CARIIN REKOMENDASI */}
            {appMode === "discover" && (
              <>
                <div data-otti-ledge className="pop-box p-4 sm:p-7 space-y-4 sm:space-y-5">
                  <div className="space-y-1.5 sm:space-y-2">
                    <label
                      htmlFor="discover-query-input"
                      className="block text-[13.5px] sm:text-[14px] font-extrabold text-[#141B29]"
                    >
                      Lagi cari barang atau layanan apa?
                    </label>
                    <textarea
                      id="discover-query-input"
                      rows={3}
                      maxLength={400}
                      value={discoverQuery}
                      onChange={(e) => {
                        setDiscoverQuery(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="Misal: Keyboard gaming switch tactile, Sunscreen gak perih di mata, atau Kursi kerja ergonomis"
                      className="w-full min-h-[96px] rounded-[13px] border-[1.5px] border-[#141B29] bg-[#F6F5F0] focus:bg-white p-3.5 sm:p-4 text-[16px] sm:text-[14.5px] placeholder-[#8C96A8] outline-none resize-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-3.5">
                    <div className="sm:col-span-8 space-y-1.5">
                      <label
                        htmlFor="discover-priority-input"
                        className="flex items-center gap-1.5 text-[12.5px] sm:text-[13px] font-bold text-[#4C5667]"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5 text-[#1E40AF]" />
                        <span>Priority / syarat khusus kamu</span>
                      </label>
                      <input
                        id="discover-priority-input"
                        type="text"
                        maxLength={300}
                        value={customPriority}
                        onChange={(e) => setCustomPriority(e.target.value)}
                        placeholder="Misal: Design clean, wireless, awet harian"
                        className="w-full h-[46px] rounded-[13px] border-[1.5px] border-[#141B29] bg-[#F6F5F0] focus:bg-white px-3.5 sm:px-4 text-[16px] sm:text-[14px] placeholder-[#8C96A8] outline-none"
                      />
                    </div>
                    <div className="sm:col-span-4 space-y-1.5">
                      <label
                        htmlFor="discover-budget-input"
                        className="flex items-center gap-1.5 text-[12.5px] sm:text-[13px] font-bold text-[#4C5667]"
                      >
                        <Wallet className="w-3.5 h-3.5 text-[#1E40AF]" />
                        <span>Max budget</span>
                      </label>
                      <input
                        id="discover-budget-input"
                        type="text"
                        maxLength={80}
                        value={maxBudget}
                        onChange={(e) => setMaxBudget(e.target.value)}
                        placeholder="Misal: Rp 1.5 juta"
                        className="w-full h-[46px] rounded-[13px] border-[1.5px] border-[#141B29] bg-[#F6F5F0] focus:bg-white px-3.5 sm:px-4 text-[16px] sm:text-[14px] placeholder-[#8C96A8] outline-none"
                      />
                    </div>
                  </div>

                  <div className="pt-3 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 border-t-[1.5px] border-[#E2E5EB]">
                    <span className="text-[12.5px] sm:text-[13px] text-[#4C5667] text-center sm:text-left">
                      Hasil langsung berupa{" "}
                      <strong className="text-[#141B29]">
                        3–4 merek &amp; model nyata
                      </strong>{" "}
                      + link sumber web asli.
                    </span>
                    <button
                      type="button"
                      onClick={handleDiscover}
                      className="btn-pop w-full sm:w-auto h-[48px] px-7 text-[15px] inline-flex items-center justify-center gap-2 shrink-0"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Minta Otti cariin</span>
                      <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                    </button>
                  </div>
                </div>

                {/* Discovery Quick Inspiration Cards */}
                <div className="space-y-3">
                  <div className="text-[13px] sm:text-[13.5px] font-extrabold text-center text-[#4C5667]">
                    Butuh inspirasi? Tap contoh ini biar langsung keisi:
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                    {DISCOVER_EXAMPLES.map((ex) => (
                      <button
                        key={ex.title}
                        type="button"
                        onClick={() => {
                          setDiscoverQuery(ex.query);
                          setCustomPriority(ex.priority);
                          setMaxBudget(ex.budget);
                          setErrorMsg(null);
                        }}
                        style={{ background: getAdaptiveSwatch(ex.cardBg) }}
                        className="pop-box pop-lift p-3.5 sm:p-4 text-left cursor-pointer space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="inline-block text-[11px] sm:text-[11.5px] font-extrabold px-2.5 py-0.5 rounded-full text-white border border-[#141B29]"
                            style={{ background: ex.badgeBg }}
                          >
                            {ex.badge}
                          </span>
                          <span className="text-[12px] font-bold text-[#4C5667]">
                            {ex.budget}
                          </span>
                        </div>
                        <div className="font-extrabold text-[15px] sm:text-[15.5px] text-[#141B29]">
                          {ex.title}
                        </div>
                        <div className="text-[12.5px] sm:text-[13px] text-[#4C5667]">
                          {ex.subtitle}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* MENU 1: COMPARE / BANDINGIN BARANG */}
            {appMode === "compare" && (
              <>
            {/* Main Pop-Bento Composer */}
            <div data-otti-ledge className="pop-box p-4 sm:p-7 space-y-4 sm:space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 border-b-[1.5px] border-[#E2E5EB] pb-3.5 sm:pb-4">
                <div className="grid grid-cols-3 sm:flex gap-1.5 sm:gap-2">
                  {(
                    [
                      { id: "name", label: "Nama / Link", shortLabel: "Nama/Link" },
                      { id: "paste", label: "Paste deskripsi", shortLabel: "Paste teks" },
                      { id: "photo", label: "Upload screenshot", shortLabel: "Screenshot" },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setInputMode(m.id);
                        setActivePreset(null);
                        setErrorMsg(null);
                      }}
                      className={`px-2 sm:px-4 py-2 sm:py-1.5 rounded-full text-[12px] sm:text-[13px] font-bold border-[1.5px] border-[#141B29] cursor-pointer transition-colors text-center truncate ${
                        inputMode === m.id
                          ? "bg-[#141B29] text-white"
                          : "bg-white text-[#141B29] hover:bg-[#F6F5F0]"
                      }`}
                    >
                      <span className="sm:hidden">{m.shortLabel}</span>
                      <span className="hidden sm:inline">{m.label}</span>
                    </button>
                  ))}
                </div>
                <div className="flex justify-between sm:justify-end items-center">
                  <span className="sm:hidden text-[12px] font-semibold text-[#647084]">
                    {inputMode === "photo"
                      ? "Upload gambar produk"
                      : inputMode === "paste"
                        ? "Pisahkan tiap item"
                        : "Masukkan 2–4 pilihan"}
                  </span>
                  <span className="text-[12px] sm:text-[12.5px] font-bold px-2.5 py-0.5 rounded-full bg-[#F3E4B8] border border-[#141B29]">
                    {inputMode === "photo"
                      ? `${uploadedImages.length}/4 foto`
                      : `${slots.length}/4 items`}
                  </span>
                </div>
              </div>

              {/* Mode A: Name / Link Slots */}
              {inputMode === "name" && (
                <div className="space-y-3">
                  <div className="space-y-2.5">
                    {slots.map((val, idx) => (
                      <div key={idx} className="flex items-center gap-2 sm:gap-2.5">
                        <span className="w-8 h-8 rounded-[10px] bg-[#DCE7F5] text-[#1E3A8A] border-[1.5px] border-[#141B29] text-[13px] font-extrabold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <input
                          type="text"
                          value={val}
                          onChange={(e) =>
                            handleSlotChange(idx, e.target.value)
                          }
                          placeholder={
                            idx === 0
                              ? "Misal: Somethinc Cushion / MacBook M2"
                              : "Barang pembandingnya..."
                          }
                          className="flex-1 min-w-0 h-[46px] rounded-[13px] border-[1.5px] border-[#141B29] bg-[#F6F5F0] focus:bg-white px-3.5 sm:px-4 text-[16px] sm:text-[14.5px] placeholder-[#8C96A8] outline-none"
                        />
                        {slots.length > 2 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveSlot(idx)}
                            aria-label={`Hapus item ${idx + 1}`}
                            className="w-9 h-9 rounded-full hover:bg-[#F3DCE0] text-[#647084] hover:text-[#7D2434] bg-transparent border-0 cursor-pointer flex items-center justify-center shrink-0"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2 pt-1">
                    {slots.length < 4 ? (
                      <button
                        type="button"
                        onClick={handleAddSlot}
                        className="text-[13.5px] sm:text-[14px] font-extrabold text-[#1E40AF] hover:underline bg-transparent border-0 cursor-pointer inline-flex items-center gap-1 self-start p-0"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Tambah item ke-{slots.length + 1}</span>
                      </button>
                    ) : (
                      <span className="text-[12.5px] sm:text-[13px] font-bold text-[#647084]">
                        Maksimal 4 items per compare
                      </span>
                    )}
                    <span className="text-[12px] text-[#647084]">
                      Ketik nama produk atau link web lengkap (kalau link pendek
                      Shopee `shp.ee`, pakai tab Screenshot ya)
                    </span>
                  </div>
                </div>
              )}

              {/* Mode B: Paste Description */}
              {inputMode === "paste" && (
                <div className="space-y-2.5">
                  <p className="text-[13px] sm:text-[13.5px] text-[#4C5667] leading-relaxed">
                    Paste aja detail, deskripsi, atau catatan pilihan yang mau
                    kamu bandingin di bawah (pisahin pakai 1 baris kosong antar
                    item ya).
                  </p>
                  <textarea
                    rows={4}
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    placeholder={
                      "Somethinc Copy Paste Cushion 185rb isi 15g\n\nSkintific Cover All Cushion 169rb isi 11g"
                    }
                    className="w-full rounded-[13px] border-[1.5px] border-[#141B29] bg-[#F6F5F0] focus:bg-white p-3.5 sm:p-4 text-[16px] sm:text-[14px] outline-none resize-none"
                  />
                </div>
              )}

              {/* Instant Heads-up if user pasted an opaque Shopee / TikTok shortlink */}
              {hasOpaqueShortlink && (
                <div className="rounded-[13px] border-[1.5px] border-[#141B29] bg-[#F3E4B8] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-[12.5px] sm:text-[13px] text-[#3B2F10]">
                  <p className="leading-snug m-0">
                    <strong>Otti gak bisa tembus link ini:</strong> Link pendek{" "}
                    <code className="font-mono font-bold">shp.ee</code> /{" "}
                    <code className="font-mono font-bold">vt.tiktok.com</code>{" "}
                    gak nyantumin nama produk &amp; halamannya dikunci login.
                    Daripada Otti nebak ngawur, ketik nama produknya atau lempar
                    screenshot-nya aja ya.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setInputMode("photo");
                      setErrorMsg(null);
                    }}
                    className="px-3.5 py-1.5 rounded-full bg-[#141B29] text-white text-[12px] font-extrabold border-0 cursor-pointer shrink-0 self-start sm:self-auto"
                  >
                    Pindah ke Screenshot
                  </button>
                </div>
              )}

              {/* Mode C: Screenshot Upload (Append + Thumbnail Previews) */}
              {inputMode === "photo" && (
                <div className="space-y-3">
                  <input
                    id="screenshot-input"
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={uploadedImages.length >= 4}
                    onChange={handleFileSelect}
                    className="hidden"
                  />

                  {uploadedImages.length === 0 ? (
                    <label
                      htmlFor="screenshot-input"
                      className="block border-2 border-dashed border-[#141B29] hover:bg-[#DCE7F5]/35 rounded-[14px] sm:rounded-[16px] bg-[#F6F5F0] p-5 sm:p-7 text-center cursor-pointer transition-colors"
                    >
                      <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-[12px] bg-[#DCE7F5] border-[1.5px] border-[#141B29] text-[#1E40AF] mx-auto flex items-center justify-center mb-2">
                        <ImagePlus className="w-5 h-5" />
                      </div>
                      <div className="text-[14.5px] sm:text-[15px] font-extrabold">
                        Tap untuk upload screenshot produk (maks 4)
                      </div>
                      <div className="text-[12.5px] sm:text-[13px] text-[#4C5667] mt-1">
                        Bisa tambah satu per satu — cocok buat keranjang, etalase toko, atau brosur
                      </div>
                    </label>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
                        {uploadedImages.map((img, i) => (
                          <div
                            key={`${img.name}-${i}`}
                            className="relative rounded-[13px] border-[1.5px] border-[#141B29] bg-white shadow-[0_2px_0_#141B29] overflow-hidden flex flex-col"
                          >
                            <div className="relative aspect-[4/3] bg-[#F6F5F0] overflow-hidden border-b border-[#141B29]/15">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={`data:${img.mimeType};base64,${img.base64}`}
                                alt={img.name}
                                className="w-full h-full object-cover"
                              />
                              <span className="absolute left-1.5 top-1.5 text-[10px] font-mono font-extrabold px-1.5 py-0.5 rounded-full bg-white/95 text-[#141B29] border border-[#141B29]">
                                #{i + 1}
                              </span>
                              <button
                                type="button"
                                aria-label={`Hapus screenshot ${img.name}`}
                                onClick={() =>
                                  updateUploadedImages(
                                    uploadedImagesRef.current.filter(
                                      (_, idx) => idx !== i
                                    )
                                  )
                                }
                                className="absolute right-1.5 top-1.5 w-6 h-6 rounded-full bg-white hover:bg-[#F3DCE0] text-[#141B29] hover:text-[#7D2434] border-[1.5px] border-[#141B29] cursor-pointer flex items-center justify-center transition-colors"
                              >
                                <X className="w-3.5 h-3.5 stroke-[2.75]" />
                              </button>
                            </div>
                            <div
                              title={img.name}
                              className="px-2 py-1.5 text-[11px] font-bold text-[#3B4454] truncate bg-white"
                            >
                              {img.name}
                            </div>
                          </div>
                        ))}
                      </div>

                      {uploadedImages.length < 4 ? (
                        <label
                          htmlFor="screenshot-input"
                          className="w-full min-h-[44px] px-4 py-2.5 rounded-[13px] border-2 border-dashed border-[#141B29] bg-[#F6F5F0] hover:bg-[#DCE7F5]/40 text-[#1E40AF] text-[13px] sm:text-[13.5px] font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                        >
                          <Plus className="w-4 h-4 stroke-[2.75]" />
                          <span>
                            Tambah screenshot lagi ({uploadedImages.length}/4)
                          </span>
                        </label>
                      ) : (
                        <div className="text-[12px] font-bold text-[#4C5667] text-center bg-[#F6F5F0] border border-[#141B29]/25 rounded-[11px] px-3 py-2">
                          Maksimal 4 screenshot terpasang — klik tombol × di foto kalau mau ganti.
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Optional Priority & Max Budget (collapsible on mobile, always open on desktop) */}
              <div className="rounded-[14px] border-[1.5px] border-[#141B29] bg-[#FAF9F5] p-3.5 sm:p-4 space-y-3">
                <button
                  type="button"
                  onClick={() => setMobilePrefOpen((prev) => !prev)}
                  className="w-full flex items-center justify-between gap-2 bg-transparent border-0 p-0 cursor-pointer sm:cursor-default text-left"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-7 h-7 rounded-[9px] bg-[#F3E4B8] text-[#3B2F10] border-[1.5px] border-[#141B29] flex items-center justify-center shrink-0">
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                    </span>
                    <span className="text-[13.5px] sm:text-[14px] font-extrabold text-[#141B29] whitespace-nowrap">
                      Priority &amp; budget
                    </span>
                    <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-white border border-[#141B29] text-[#4C5667] shrink-0">
                      Opsional
                    </span>
                  </div>
                  <span className="hidden sm:inline text-[12px] text-[#647084] shrink-0">
                    Biar langsung keluar rekomendasi personal
                  </span>
                  <span className="sm:hidden text-[#141B29] shrink-0">
                    {mobilePrefOpen || customPriority || maxBudget ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </span>
                </button>

                <div
                  className={`${
                    mobilePrefOpen || customPriority || maxBudget
                      ? "grid"
                      : "hidden sm:grid"
                  } grid-cols-1 sm:grid-cols-12 gap-3`}
                >
                  <div className="sm:col-span-8 space-y-1">
                    <label
                      htmlFor="custom-priority-input"
                      className="block text-[12px] font-bold text-[#4C5667]"
                    >
                      Apa yang paling penting buat kamu?
                    </label>
                    <input
                      id="custom-priority-input"
                      type="text"
                      maxLength={300}
                      value={customPriority}
                      onChange={(e) => setCustomPriority(e.target.value)}
                      placeholder="Misal: kulit oily gak oxidize, enteng dibawa kuliah..."
                      className="w-full h-[44px] sm:h-[42px] rounded-[12px] border-[1.5px] border-[#141B29] bg-white px-3.5 text-[16px] sm:text-[13.5px] placeholder-[#8C96A8] outline-none focus:ring-2 focus:ring-[#1E40AF]/25"
                    />
                  </div>
                  <div className="sm:col-span-4 space-y-1">
                    <label
                      htmlFor="max-budget-input"
                      className="flex items-center gap-1 text-[12px] font-bold text-[#4C5667]"
                    >
                      <Wallet className="w-3.5 h-3.5 text-[#1E40AF]" />
                      <span>Max budget</span>
                    </label>
                    <input
                      id="max-budget-input"
                      type="text"
                      maxLength={80}
                      value={maxBudget}
                      onChange={(e) => setMaxBudget(e.target.value)}
                      placeholder="Misal: Rp 200rb / 12 jt"
                      className="w-full h-[44px] sm:h-[42px] rounded-[12px] border-[1.5px] border-[#141B29] bg-white px-3.5 text-[16px] sm:text-[13.5px] placeholder-[#8C96A8] outline-none focus:ring-2 focus:ring-[#1E40AF]/25"
                    />
                  </div>
                </div>
              </div>

              {/* Action Row */}
              <div className="pt-1 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-[12.5px] sm:text-[13px] text-[#4C5667] text-center sm:text-left">
                  Preset di bawah{" "}
                  <strong className="text-[#141B29]">
                    free &amp; gak makan kuota
                  </strong>
                  .
                </span>
                <button
                  type="button"
                  onClick={handleCompare}
                  disabled={inputMode === "photo" && encodingCount > 0}
                  className="btn-pop w-full sm:w-auto h-[48px] px-7 text-[15px] inline-flex items-center justify-center gap-2 shrink-0"
                >
                  <span>Cek bareng Otti</span>
                  <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                </button>
              </div>
            </div>

            {/* Viral Presets */}
            <div className="space-y-3">
              <div className="text-[13px] sm:text-[13.5px] font-extrabold text-center text-[#4C5667]">
                Atau test drive pakai preset viral ini:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                {PRESET_CARDS.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => handlePickPreset(p.key)}
                    style={{ background: getAdaptiveSwatch(p.cardBg) }}
                    className={`pop-box pop-lift p-3.5 sm:p-4 text-left cursor-pointer space-y-1.5 ${
                      activePreset === p.key ? "ring-2 ring-[#1E40AF]" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="inline-block text-[11px] sm:text-[11.5px] font-extrabold px-2.5 py-0.5 rounded-full text-white border border-[#141B29]"
                        style={{ background: p.badgeBg }}
                      >
                        {p.badge}
                      </span>
                      <span className="text-[12px] font-semibold text-[#647084]">
                        {p.countLabel}
                      </span>
                    </div>
                    <div className="font-extrabold text-[15px] sm:text-[15.5px] text-[#141B29]">
                      {p.title}
                    </div>
                    <div className="text-[12.5px] sm:text-[13px] text-[#4C5667]">
                      {p.subtitle}
                    </div>
                  </button>
                ))}
              </div>
            </div>
              </>
            )}
          </section>
        )}

        {/* STAGE 2: SCANNING LOADER (WITH OTTI DETECTIVE ILLUSTRATION) */}
        {stage === "loading" && (
          <section className="max-w-[480px] mx-auto py-10 sm:py-14 text-center space-y-5 fade-in">
            <div className="relative w-32 h-32 sm:w-36 sm:h-36 rounded-[22px] bg-[#F6F5F0] border-[1.5px] border-[#141B29] shadow-[0_4px_0_#141B29] mx-auto overflow-hidden">
              <Image
                src="/otti-inspect.jpg"
                alt="Otti sedang memeriksa detail produk"
                width={160}
                height={160}
                priority
                className="w-full h-full object-cover"
              />
            </div>
            <div className="space-y-1">
              <h2 className="text-[22px] sm:text-[24px] font-extrabold text-[#141B29]">
                {appMode === "discover"
                  ? "Bentar ya, Otti lagi ubek-ubek pilihannya..."
                  : "Bentar ya, Otti lagi ngintip detailnya..."}
              </h2>
              <p className="text-[14.5px] sm:text-[15px] text-[#4C5667]">
                {appMode === "discover"
                  ? "Yang cuma menang iklan Otti buang, cuma nyisain 3–4 barang beneran yang worth it."
                  : streamStageLabel ||
                    "Kaca pembesar udah naik — Otti lagi nyari mana yang beneran bagus, mana yang cuma gimmick."}
              </p>
            </div>
            <div data-otti-ledge className="pop-box p-5 text-left space-y-2.5 text-[14px]">
              <div className="flex items-center gap-2.5 font-bold text-[#141B29]">
                {loadStep > 1 ? (
                  <Check className="w-4 h-4 text-[#0F766E] stroke-[3]" />
                ) : (
                  <span className="text-[#1E40AF]">●</span>
                )}
                <span>
                  {appMode === "discover"
                    ? loadStep > 1
                      ? "Barang-barang benerannya udah ketemu"
                      : "Nyari barang nyata yang dijual di pasaran Indonesia"
                    : loadStep > 1
                      ? "Harga & hitungan aslinya udah ketangkap"
                      : "Ngintip harga asli & biaya tambahannya"}
                </span>
              </div>
              <div
                className={`flex items-center gap-2.5 ${
                  loadStep >= 2 ? "font-bold text-[#141B29]" : "text-[#94A0B4]"
                }`}
              >
                {loadStep > 2 ? (
                  <Check className="w-4 h-4 text-[#0F766E] stroke-[3]" />
                ) : loadStep === 2 ? (
                  <span className="text-[#1E40AF]">●</span>
                ) : (
                  <span>○</span>
                )}
                <span>
                  {appMode === "discover"
                    ? loadStep > 2
                      ? "Harga pasaran & minusnya udah Otti cek"
                      : "Cek harga pasaran, biaya asli & minus tiap barang"
                    : loadStep > 2
                      ? "Klaim iklan yang lebay udah Otti bongkar"
                      : "Ngecek klaim iklan vs review asli orang-orang"}
                </span>
              </div>
              <div
                className={`flex items-center gap-2.5 ${
                  loadStep >= 3 ? "font-bold text-[#141B29]" : "text-[#94A0B4]"
                }`}
              >
                {loadStep === 3 ? (
                  <span className="text-[#1E40AF]">●</span>
                ) : (
                  <span>○</span>
                )}
                <span>
                  {appMode === "discover"
                    ? "Milihin yang paling layak masuk keranjang kamu..."
                    : "Ngerapiin catatan jujur Otti buat kamu..."}
                </span>
              </div>
            </div>
          </section>
        )}

        {/* STAGE 3: COMPARISON WORKSPACE */}
        {stage === "result" && dataset && (
          <ComparisonWorkspace
            key={compareRunId}
            dataset={dataset}
            meta={meta}
            shareSeed={shareSeed}
            initialPriority={customPriority}
            initialBudget={maxBudget}
            vipCode={vipCode}
            isAuditing={isAuditing}
            onDatasetChange={setDataset}
            onOttiReact={triggerOttiReaction}
          />
        )}
      </main>

      <footer className="border-t-[1.5px] border-[#141B29] bg-white py-5 mt-8">
        <div className="max-w-[1120px] mx-auto px-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2.5 text-[12.5px] text-[#4C5667]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-[#141B29]">
              Otti · Si Kecil Anti-Ketipu Iklan
            </span>
            <span
              title={`Versi aplikasi: v${APP_VERSION}`}
              className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#F6F5F0] text-[#4C5667] border border-[#141B29]/30"
            >
              v{APP_VERSION}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span>
              Next.js + TypeScript · Gemini AI + Google Search Grounding
            </span>
            <button
              type="button"
              onClick={() => setOttiEnabled((prev) => !prev)}
              className="text-[11.5px] font-extrabold px-2.5 py-1 rounded-full bg-[#F6F5F0] hover:bg-[#F3E4B8] text-[#141B29] border border-[#141B29] cursor-pointer"
            >
              {ottiEnabled ? "Sembunyiin Otti" : "Munculin Otti"}
            </button>
          </div>
        </div>
      </footer>

      <OttiPetOverlay
        stage={stage}
        loadStep={loadStep}
        reaction={ottiReaction}
        enabled={ottiEnabled}
      />

      <VipModal
        open={vipModalOpen}
        quota={quota}
        onClose={() => setVipModalOpen(false)}
        onUnlocked={(code, nextQuota) => {
          setVipCode(code);
          setQuota(nextQuota);
          triggerOttiReaction("celebrate", "Asik VIP nyala! Otti siap lembur!");
          if (typeof window !== "undefined") {
            window.sessionStorage.setItem("cekdulu_vip", code);
          }
        }}
      />
    </div>
  );
}
