import { NextResponse, type NextRequest } from "next/server";
import { ImageResponse } from "next/og";
import { describeStalePrice, formatCheckedAt } from "@/lib/checked-at";
import { getClientIp } from "@/lib/ip";
import { ReportCardRequestSchema, type ComparisonDataset } from "@/lib/schema";
import { headlineNamesOther, rankItems } from "@/lib/scoring";
import { checkAndConsumeShareQuota } from "@/lib/storage";
import { APP_VERSION } from "@/lib/version";

const CARD_HEADER_BG = ["#DCE7F5", "#F3DCE0", "#F3E4B8", "#DDEBE4"];

function clip(text: string | undefined | null, max: number): string {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (clean.length <= max) return clean;
  return clean.slice(0, max - 1).trimEnd() + "...";
}

/** Renders the caller's own result as a PNG. Nothing is stored. */
export async function POST(req: NextRequest) {
  const body: unknown = await req.json().catch(() => null);
  const parsed = ReportCardRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Data perbandingannya gak lengkap buat dijadiin gambar." },
      { status: 400 }
    );
  }

  const gate = await checkAndConsumeShareQuota(
    "png",
    getClientIp(req),
    req.headers.get("x-vip-code")
  );
  if (!gate.allowed) {
    return NextResponse.json(
      { error: "Batas simpan PNG hari ini udah penuh. Coba lagi besok ya!" },
      { status: 429 }
    );
  }

  try {
    const png = await buildReportImage(parsed.data.dataset).arrayBuffer();
    return new Response(png, {
      headers: { "Content-Type": "image/png", "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[Otti] /api/card PNG render error:", err);
    return NextResponse.json(
      { error: "Gagal bikin gambar PNG. Coba klik lagi ya." },
      { status: 500 }
    );
  }
}

function buildReportImage(ds: ComparisonDataset): ImageResponse {
  const rec = ds.recommendation;
  const { ranked, tied } = rankItems(
    ds.items,
    (it) => rec?.itemScores?.[it.id] ?? it.scores.balanced
  );
  const isPick = (id: string) => id === rec?.recommendedItemId;
  // Same order as on the page: Otti's pick first, then by score
  const sortedItems = [
    ...ranked.filter((it) => isPick(it.id)),
    ...ranked.filter((it) => !isPick(it.id)),
  ];
  const isTie = !rec && tied.length > 0;
  // No crown when it is too close, or when Otti advised against all of them
  const winner = isTie || rec?.recommendedItemId === null ? null : sortedItems[0];

  const hasVariantWarning = Boolean(ds.variantWarning?.trim());
  const hasRec = Boolean(rec);
  const hasSleeper = Boolean(ds.sleeperPick);

  const width = 1080;
  const cardUnitHeight = 330;
  const height =
    305 +
    (hasRec ? 205 : 0) +
    (hasVariantWarning ? 84 : 0) +
    sortedItems.length * cardUnitHeight +
    (hasSleeper ? 170 : 0) +
    95;

  return new ImageResponse(
      (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            background: "#F6F5F0",
            padding: "36px",
            fontFamily: "sans-serif",
            color: "#141B29",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
            {/* TOP BRAND BAR */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                width: "100%",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <div
                  style={{
                    display: "flex",
                    background: "#1E40AF",
                    color: "#FFFFFF",
                    border: "2px solid #141B29",
                    borderRadius: "999px",
                    padding: "8px 20px",
                    fontSize: "19px",
                    fontWeight: 800,
                  }}
                >
                  OTTI · LAPORAN BANDINGIN
                </div>
                <div
                  style={{
                    display: "flex",
                    background: "#DCE7F5",
                    color: "#1E3A8A",
                    border: "2px solid #141B29",
                    borderRadius: "999px",
                    padding: "8px 18px",
                    fontSize: "18px",
                    fontWeight: 800,
                  }}
                >
                  {clip(ds.tag, 32)}
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  background: "#F3E4B8",
                  color: "#141B29",
                  border: "2px solid #141B29",
                  borderRadius: "999px",
                  padding: "7px 16px",
                  fontSize: "17px",
                  fontWeight: 800,
                }}
              >
                {`v${APP_VERSION}`}
              </div>
            </div>

            {/* VERDICT HERO BOX */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "14px",
                background: "#FFFFFF",
                border: "2px solid #141B29",
                borderRadius: "24px",
                boxShadow: "0 6px 0 #141B29",
                padding: "24px 28px",
              }}
            >
              {rec && headlineNamesOther(ds.headline, sortedItems) && (
                <div
                  style={{
                    display: "flex",
                    fontSize: "16px",
                    fontWeight: 700,
                    color: "#4C5667",
                  }}
                >
                  Secara umum, sebelum lihat prioritas:
                </div>
              )}
              <div
                style={{
                  display: "flex",
                  fontSize: "32px",
                  fontWeight: 800,
                  lineHeight: 1.22,
                  color: "#141B29",
                }}
              >
                {clip(ds.headline, 128)}
              </div>
              {winner && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    background: "#DDEBE4",
                    border: "2px solid #141B29",
                    borderRadius: "16px",
                    padding: "12px 18px",
                    gap: "12px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        background: "#0F766E",
                        color: "#FFFFFF",
                        borderRadius: "999px",
                        padding: "4px 12px",
                        fontSize: "14px",
                        fontWeight: 800,
                      }}
                    >
                      {rec ? "PALING PAS" : "PALING WORTH IT"}
                    </div>
                    <div
                      style={{
                        display: "flex",
                        fontSize: "20px",
                        fontWeight: 800,
                        color: "#141B29",
                      }}
                    >
                      {clip(winner.name, 38)}
                    </div>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      fontSize: "18px",
                      fontWeight: 800,
                      color: "#0F766E",
                    }}
                  >
                    {`Skor ${rec?.itemScores?.[winner.id] ?? winner.scores.balanced}% · ${clip(winner.tagPrice, 24)}`}
                  </div>
                </div>
              )}
            </div>

            {/* OPTIONAL PERSONAL RECOMMENDATION BOX */}
            {rec && (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                  background: "#F3E4B8",
                  border: "2px solid #141B29",
                  borderRadius: "20px",
                  padding: "18px 24px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      background: "#1E40AF",
                      color: "#FFFFFF",
                      borderRadius: "999px",
                      padding: "4px 14px",
                      fontSize: "14px",
                      fontWeight: 800,
                    }}
                  >
                    PILIHAN OTTI SESUAI PRIORITY KAMU
                  </div>
                  {rec.budgetLabel && (
                    <div
                      style={{
                        display: "flex",
                        fontSize: "15px",
                        fontWeight: 800,
                        color: "#3B2F10",
                      }}
                    >
                      {`Budget: ${clip(rec.budgetLabel, 28)}`}
                    </div>
                  )}
                </div>
                <div
                  style={{
                    display: "flex",
                    fontSize: "21px",
                    fontWeight: 800,
                    color: "#141B29",
                  }}
                >
                  {clip(rec.headline, 108)}
                </div>
                <div
                  style={{
                    display: "flex",
                    fontSize: "16px",
                    fontWeight: 600,
                    color: "#3B2F10",
                    lineHeight: 1.38,
                  }}
                >
                  {clip(rec.reasoning.slice(0, 2).join(" · "), 185)}
                </div>
              </div>
            )}

            {/* OPTIONAL VARIANT WARNING */}
            {hasVariantWarning && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  background: "#FBF3F4",
                  border: "2px solid #9F3A4C",
                  borderRadius: "16px",
                  padding: "14px 20px",
                  fontSize: "16px",
                  fontWeight: 700,
                  color: "#7D2434",
                }}
              >
                {`PERHATIAN VARIAN: ${clip(ds.variantWarning, 128)}`}
              </div>
            )}

            {/* FULL CONTENDER BREAKDOWN CARDS */}
            {sortedItems.map((item, idx) => {
              const score = rec?.itemScores?.[item.id] ?? item.scores.balanced;
              const isTop = item === winner;
              const staleMonth = describeStalePrice(item.priceDate, item.checkedAt);
              const hasPriceProof = !item.priceFromUser && !!item.priceSourceIndices?.length;
              return (
                <div
                  key={item.id}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    background: "#FFFFFF",
                    border: "2px solid #141B29",
                    borderRadius: "22px",
                    boxShadow: "0 5px 0 #141B29",
                    overflow: "hidden",
                  }}
                >
                  {/* Card Header */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      background: CARD_HEADER_BG[idx % CARD_HEADER_BG.length],
                      borderBottom: "2px solid #141B29",
                      padding: "14px 22px",
                      gap: "14px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "5px",
                        flex: 1,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            background: isTop ? "#1E40AF" : "#FFFFFF",
                            color: isTop ? "#FFFFFF" : "#141B29",
                            border: "2px solid #141B29",
                            borderRadius: "999px",
                            padding: "3px 12px",
                            fontSize: "13px",
                            fontWeight: 800,
                          }}
                        >
                          {isTop
                            ? rec
                              ? "#1 PALING PAS"
                              : "#1 PALING WORTH IT"
                            : isTie && tied.includes(item)
                              ? "BEDA TIPIS"
                              : `OPSI #${idx + 1}`}
                        </div>
                        {item.checkedAt && (
                          <div
                            style={{
                              display: "flex",
                              background: hasPriceProof && !staleMonth
                                ? "#DDEBE4"
                                : "#F3E4B8",
                              color: hasPriceProof && !staleMonth
                                ? "#174D3C"
                                : "#3B2F10",
                              border: "1px solid #141B29",
                              borderRadius: "999px",
                              padding: "3px 10px",
                              fontSize: "13px",
                              fontWeight: 800,
                            }}
                          >
                            {item.priceFromUser
                              ? "Harga dari kamu"
                              : staleMonth
                                ? `Harga lama, per ${staleMonth}`
                                : hasPriceProof
                                  ? `Ada sumber harga · ${formatCheckedAt(item.checkedAt)}`
                                  : `Harga belum terverifikasi · ${formatCheckedAt(item.checkedAt)}`}
                          </div>
                        )}
                        {item.variantAssumed && (
                          <div
                            style={{
                              display: "flex",
                              fontSize: "14px",
                              fontWeight: 700,
                              color: "#4C5667",
                            }}
                          >
                            {`Patokan: ${clip(item.variantAssumed, 30)}`}
                          </div>
                        )}
                      </div>
                      <div
                        style={{
                          display: "flex",
                          fontSize: "24px",
                          fontWeight: 800,
                          color: "#141B29",
                        }}
                      >
                        {clip(item.name, 44)}
                      </div>
                    </div>

                    {/* Price + Score Right Block */}
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "12px",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "flex-end",
                          gap: "2px",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            fontSize: "14px",
                            fontWeight: 700,
                            color: "#4C5667",
                          }}
                        >
                          {`Harga: ${clip(item.tagPrice, 22)}`}
                        </div>
                        <div
                          style={{
                            display: "flex",
                            fontSize: "18px",
                            fontWeight: 800,
                            color: "#1E40AF",
                          }}
                        >
                          {`Biaya: ${clip(item.realPrice, 26)}`}
                        </div>
                      </div>
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          justifyContent: "center",
                          background: "#FFFFFF",
                          border: "2px solid #141B29",
                          borderRadius: "14px",
                          padding: "6px 12px",
                          minWidth: "70px",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            fontSize: "22px",
                            fontWeight: 800,
                            color: "#141B29",
                          }}
                        >
                          {`${score}%`}
                        </div>
                        <div
                          style={{
                            display: "flex",
                            fontSize: "11px",
                            fontWeight: 800,
                            color: "#4C5667",
                          }}
                        >
                          SKOR
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Card Body: 2 Columns */}
                  <div
                    style={{
                      display: "flex",
                      gap: "18px",
                      padding: "16px 22px",
                      width: "100%",
                    }}
                  >
                    {/* Left Column */}
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "9px",
                        width: "54%",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          fontSize: "16px",
                          fontWeight: 700,
                          color: "#3B4454",
                          lineHeight: 1.32,
                        }}
                      >
                        {clip(item.vibeLine, 105)}
                      </div>

                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: "4px",
                        }}
                      >
                        {item.good.slice(0, 2).map((g, gi) => (
                          <div
                            key={gi}
                            style={{
                              display: "flex",
                              fontSize: "15px",
                              fontWeight: 600,
                              color: "#174D3C",
                              lineHeight: 1.32,
                            }}
                          >
                            {`+ ${clip(g, 88)}`}
                          </div>
                        ))}
                      </div>

                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: "4px",
                          background: "#F3E4B8",
                          border: "2px solid #141B29",
                          borderRadius: "12px",
                          padding: "9px 13px",
                          fontSize: "14px",
                          color: "#3B2F10",
                          lineHeight: 1.32,
                        }}
                      >
                        <div style={{ display: "flex", fontWeight: 800 }}>
                          {`Awas minusnya: ${clip(item.minus, 100)}`}
                        </div>
                        {item.longTermIssues && (
                          <div style={{ display: "flex", fontWeight: 600 }}>
                            {`3-6 bulan: ${clip(item.longTermIssues, 95)}`}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Right Column: Bongkar + Score Pills */}
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        gap: "10px",
                        width: "44%",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: "5px",
                          background: "#FBF3F4",
                          border: "2px solid #9F3A4C",
                          borderRadius: "14px",
                          padding: "11px 15px",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            fontSize: "13px",
                            fontWeight: 800,
                            color: "#9F3A4C",
                          }}
                        >
                          BONGKAR IKLAN VS ASLINYA
                        </div>
                        <div
                          style={{
                            display: "flex",
                            fontSize: "14px",
                            fontWeight: 700,
                            color: "#4C5667",
                            lineHeight: 1.3,
                          }}
                        >
                          {clip(item.claim, 85)}
                        </div>
                        <div
                          style={{
                            display: "flex",
                            fontSize: "15px",
                            fontWeight: 700,
                            color: "#141B29",
                            lineHeight: 1.32,
                          }}
                        >
                          {`Aslinya: ${clip(item.reality, 130)}`}
                        </div>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          gap: "8px",
                          fontSize: "13px",
                          fontWeight: 800,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            background: "#F6F5F0",
                            border: "2px solid #141B29",
                            borderRadius: "10px",
                            padding: "5px 10px",
                          }}
                        >
                          {`Hemat ${item.scores.hemat}%`}
                        </div>
                        <div
                          style={{
                            display: "flex",
                            background: "#F6F5F0",
                            border: "2px solid #141B29",
                            borderRadius: "10px",
                            padding: "5px 10px",
                          }}
                        >
                          {`Nyaman ${item.scores.nyaman}%`}
                        </div>
                        <div
                          style={{
                            display: "flex",
                            background: "#F6F5F0",
                            border: "2px solid #141B29",
                            borderRadius: "10px",
                            padding: "5px 10px",
                          }}
                        >
                          {`Awet ${item.scores.awet}%`}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* OPTIONAL WILDCARD OTTI */}
            {ds.sleeperPick && (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                  background: "#DCE7F5",
                  border: "2px solid #141B29",
                  borderRadius: "20px",
                  padding: "16px 22px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      background: "#1E40AF",
                      color: "#FFFFFF",
                      borderRadius: "999px",
                      padding: "4px 14px",
                      fontSize: "14px",
                      fontWeight: 800,
                    }}
                  >
                    WILDCARD OTTI · BELUM DICEK HARGANYA
                  </div>
                  <div
                    style={{
                      display: "flex",
                      fontSize: "17px",
                      fontWeight: 800,
                      color: "#1E3A8A",
                    }}
                  >
                    {clip(ds.sleeperPick.approxPrice, 24)}
                  </div>
                </div>
                <div
                  style={{
                    display: "flex",
                    fontSize: "21px",
                    fontWeight: 800,
                    color: "#141B29",
                  }}
                >
                  {clip(ds.sleeperPick.name, 52)}
                </div>
                <div
                  style={{
                    display: "flex",
                    fontSize: "15px",
                    fontWeight: 600,
                    color: "#1E3A8A",
                    lineHeight: 1.35,
                  }}
                >
                  {`${clip(ds.sleeperPick.whyBetter, 145)}${
                    ds.sleeperPick.tradeoff
                      ? ` (Catatan: ${clip(ds.sleeperPick.tradeoff, 70)})`
                      : ""
                  }`}
                </div>
              </div>
            )}
          </div>

          {/* FOOTER */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              borderTop: "2px solid #141B29",
              paddingTop: "14px",
              marginTop: "14px",
              fontSize: "17px",
              fontWeight: 800,
              color: "#4C5667",
            }}
          >
            <div style={{ display: "flex" }}>otti-app.vercel.app</div>
            <div style={{ display: "flex", color: "#1E40AF" }}>
              {(ds.sources?.length ?? 0) > 0
                ? `${ds.sources?.length} sumber web · Otti v${APP_VERSION}`
                : `Otti · Si Kecil Anti-Ketipu Iklan · v${APP_VERSION}`}
            </div>
          </div>
        </div>
      ),
      {
        width,
        height,
      }
  );
}
