import { ImageResponse } from "next/og";
import { getSharedComparison } from "@/lib/storage";
import { APP_VERSION } from "@/lib/version";

export const alt = "Hasil perbandingan produk oleh Otti";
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
  const record = await getSharedComparison(id);

  const tag = record?.dataset.tag ?? "Otti · Anti-Ketipu Iklan";
  const headline = record
    ? truncate(record.dataset.headline, 108)
    : "Bandingin barang sebelum beli — bongkar harga jebakan & klaim iklan lebay.";
  const items = record
    ? [...record.dataset.items]
        .sort((a, b) => b.scores.balanced - a.scores.balanced)
        .slice(0, 4)
    : [];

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
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  background: "#DCE7F5",
                  color: "#1E3A8A",
                  border: "2px solid #141B29",
                  borderRadius: "999px",
                  padding: "8px 18px",
                  fontSize: "19px",
                  fontWeight: 700,
                }}
              >
                {truncate(tag, 34)}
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

          {/* Center Verdict Headline */}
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
                fontSize: items.length > 0 ? "44px" : "48px",
                fontWeight: 800,
                color: "#141B29",
                lineHeight: 1.18,
                letterSpacing: "-0.02em",
              }}
            >
              {headline}
            </div>

            {/* Product Contender Pills */}
            {items.length > 0 && (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "14px",
                }}
              >
                {items.map((it, idx) => (
                  <div
                    key={it.id}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      background: CARD_SWATCHES[idx % CARD_SWATCHES.length],
                      border: "2.5px solid #141B29",
                      borderRadius: "18px",
                      padding: "14px 20px",
                      minWidth: items.length <= 2 ? "470px" : "245px",
                      flex: "1 1 0%",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "10px",
                      }}
                    >
                      <span
                        style={{
                          fontSize: "15px",
                          fontWeight: 800,
                          color: idx === 0 ? "#0F766E" : "#4C5667",
                        }}
                      >
                        {idx === 0 ? "#1 PILIHAN OTTI" : `OPSI #${idx + 1}`}
                      </span>
                      <span
                        style={{
                          fontSize: "16px",
                          fontWeight: 800,
                          color: "#141B29",
                          background: "#FFFFFF",
                          border: "1.5px solid #141B29",
                          borderRadius: "999px",
                          padding: "2px 10px",
                        }}
                      >
                        {it.scores.balanced}%
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: "23px",
                        fontWeight: 800,
                        color: "#141B29",
                        marginTop: "6px",
                      }}
                    >
                      {truncate(it.name, 26)}
                    </div>
                    <div
                      style={{
                        fontSize: "17px",
                        fontWeight: 700,
                        color: "#3B4454",
                        marginTop: "4px",
                      }}
                    >
                      {truncate(it.realPrice || it.tagPrice, 28)}
                    </div>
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
              Cek hitungan asli &amp; bongkar klaim iklan →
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
