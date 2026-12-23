import crypto from "node:crypto";

/**
 * Computes a collision-resistant SHA-256 fingerprint over the entire base64 image payload
 * so screenshots with identical JPEG/PNG headers/EXIF metadata never collide in cache.
 */
export function hashImageBase64(base64: string): string {
  return crypto.createHash("sha256").update(base64).digest("hex").slice(0, 16);
}
