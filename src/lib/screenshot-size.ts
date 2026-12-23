// Shorter side matches the native width of most phone screenshots, so text stays sharp.
const MAX_SHORT_SIDE = 1080;
// Stays under iOS Safari's canvas area limit (~16.7 MP).
const MAX_AREA = 10_000_000;

/**
 * Target canvas size for an uploaded screenshot. Limits the shorter side and the
 * total area rather than the longest side, so long scrolling captures keep
 * readable text instead of being squeezed into a narrow strip.
 */
export function fitScreenshotSize(
  width: number,
  height: number
): { width: number; height: number; scaled: boolean } {
  const scale = Math.min(
    1,
    MAX_SHORT_SIDE / Math.min(width, height),
    Math.sqrt(MAX_AREA / (width * height))
  );
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    scaled: scale < 1,
  };
}
