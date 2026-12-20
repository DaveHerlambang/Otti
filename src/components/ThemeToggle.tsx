"use client";

import { useEffect } from "react";
import { Moon, Sun } from "lucide-react";

const STORAGE_KEY = "color-scheme";

function getSystemScheme(): "light" | "dark" {
  if (typeof window === "undefined" || !window.matchMedia) return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function getStoredScheme(): "light" | "dark" | null {
  try {
    const val = window.localStorage.getItem(STORAGE_KEY);
    return val === "light" || val === "dark" ? val : null;
  } catch {
    return null;
  }
}

function applyMetaScheme(scheme: "light" | "dark" | null) {
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="color-scheme"]'
  );
  if (meta) {
    meta.content = scheme ?? "light dark";
  }
}

export function ThemeToggle() {
  // Keep multiple open tabs synchronized when localStorage changes
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key !== STORAGE_KEY) return;
      const next =
        e.newValue === "light" || e.newValue === "dark" ? e.newValue : null;
      applyMetaScheme(next);
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function handleToggle() {
    const system = getSystemScheme();
    const stored = getStoredScheme();
    const rendered = stored ?? system;
    const target: "light" | "dark" = rendered === "dark" ? "light" : "dark";

    try {
      window.localStorage.setItem(STORAGE_KEY, target);
    } catch {
      // still apply in-memory even if storage is blocked
    }
    applyMetaScheme(target);
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label="Ganti tema terang atau gelap"
      title="Ganti mode terang / gelap (Pop-Bento Noir)"
      className="theme-toggle-btn h-9 sm:h-[38px] px-2.5 sm:px-3 rounded-full bg-white hover:bg-[#F3E4B8] text-[#141B29] border-[1.5px] border-[#141B29] shadow-[0_2px_0_#141B29] inline-flex items-center justify-center gap-1.5 text-[12px] sm:text-[12.5px] font-extrabold cursor-pointer transition-colors shrink-0"
    >
      {/* Shown while light mode is active -> clicking switches to Dark */}
      <span className="theme-opt-to-dark inline-flex items-center gap-1.5">
        <Moon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Dark</span>
        <span className="sr-only">Aktifkan mode gelap</span>
      </span>
      {/* Shown while dark mode is active -> clicking switches to Light */}
      <span className="theme-opt-to-light inline-flex items-center gap-1.5">
        <Sun className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Light</span>
        <span className="sr-only">Aktifkan mode terang</span>
      </span>
    </button>
  );
}
