import { ImageResponse } from "next/og";
import { describeShare } from "@/lib/share-card";
import { getShare } from "@/lib/storage";
import { APP_VERSION } from "@/lib/version";

export const alt = "Barang yang lagi dibandingin bareng Otti";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

const CARD_SWATCHES = ["#DCE7F5", "#F3DCE0", "#F3E4B8", "#DDEBE4"];

function truncate(text: string, max: number): string {
  const clean = text.trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, max - 1).trimEnd() + "…";
}

export default async function ShareOpenGraphImage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const share = await getShare(id);
  const names = share?.names ?? [];
  const headline =
    share?.kind === "compare"
      ? "Kamu tim mana?"
      : share
        ? truncate(describeShare(share), 108)
        : "Bandingin barang sebelum beli, bongkar harga jebakan & klaim iklan lebay.";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          background: "#F6F5F0",
          padding: "36px",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            background: "#FFFFFF",
            border: "3px solid #141B29",
            borderRadius: "28px",
            boxShadow: "0 10px 0 #141B29",
            padding: "40px 44px",
          }}
        >
          {/* Top Brand + Category Row */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: "#1E40AF",
                  color: "#FFFFFF",
                  border: "2.5px solid #141B29",
                  borderRadius: "999px",
                  padding: "8px 20px",
                  fontSize: "20px",
                  fontWeight: 800,
                }}
              >
                OTTI · ANTI-KETIPU IKLAN
              </div>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                background: "#F3E4B8",
                color: "#141B29",
                border: "2px solid #141B29",
                borderRadius: "999px",
                padding: "7px 16px",
                fontSize: "17px",
                fontWeight: 800,
              }}
            >
              v{APP_VERSION}
            </div>
          </div>

          {/* Center Headline */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "22px",
              marginTop: "12px",
            }}
          >
            <div
              style={{
                fontSize: "48px",
                fontWeight: 800,
                color: "#141B29",
                lineHeight: 1.18,
                letterSpacing: "-0.02em",
              }}
            >
              {headline}
            </div>

            {/* Product Contender Pills */}
            {names.length > 0 && (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "14px",
                }}
              >
                {names.map((name, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      background: CARD_SWATCHES[idx % CARD_SWATCHES.length],
                      border: "2.5px solid #141B29",
                      borderRadius: "18px",
                      padding: "18px 24px",
                      width: "490px",
                      minHeight: "92px",
                      fontSize: "27px",
                      fontWeight: 800,
                      color: "#141B29",
                      lineHeight: 1.2,
                    }}
                  >
                    {truncate(name, 56)}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Footer Bar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              borderTop: "2px solid #E2E5EB",
              paddingTop: "18px",
              fontSize: "19px",
              fontWeight: 700,
              color: "#4C5667",
            }}
          >
            <span>otti-app.vercel.app/c/{id}</span>
            <span style={{ color: "#1E40AF", fontWeight: 800 }}>
              Adu versi kamu →
            </span>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
