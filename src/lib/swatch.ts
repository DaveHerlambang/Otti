const SWATCH_TOKEN_MAP: Record<string, string> = {
  "#DCE7F5": "var(--swatch-sky)",
  "#F3DCE0": "var(--swatch-rose)",
  "#F3E4B8": "var(--swatch-ochre)",
  "#DDEBE4": "var(--swatch-sage)",
  "#EEF3FA": "var(--swatch-sky-soft)",
  "#F0F5FC": "var(--swatch-sky-soft)",
  "#EFF4FC": "var(--swatch-sky-soft)",
  "#FBF3F4": "var(--swatch-rose-soft)",
  "#EDF5F1": "var(--swatch-sage-soft)",
  "#EFF7F3": "var(--swatch-sage-soft)",
  "#FBF3DA": "var(--swatch-ochre)",
  "#F6F5F0": "var(--paper)",
  "#FAF9F5": "var(--surface-2)",
  "#FAFBFD": "var(--surface-winner)",
  "#F8FBFF": "var(--surface-2)",
};

/**
 * Maps stored light-mode Pop-Bento swatch hexes to adaptive light-dark() CSS variables
 * so product cards, presets, and 2D map nodes adapt cleanly to Pop-Bento Noir dark mode.
 */
export function getAdaptiveSwatch(hex: string): string {
  const normalized = hex.trim().toUpperCase();
  return SWATCH_TOKEN_MAP[normalized] ?? `light-dark(${normalized}, #22262B)`;
}
