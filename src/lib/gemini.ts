import { GoogleGenAI, type GenerateContentResponse } from "@google/genai";
import { getVercelWifAuthClient } from "./gcp-auth";
import {
  ComparisonDatasetSchema,
  PersonalRecommendationSchema,
  type BudgetFit,
  type ComparisonDataset,
  type CompareRequest,
  type DiscoverRequest,
  type GroundingSource,
  type PersonalRecommendation,
  type ProductItem,
} from "./schema";

const SWATCH_PALETTE = ["#DCE7F5", "#F3DCE0", "#F3E4B8", "#DDEBE4"];

const SYSTEM_INSTRUCTION = `Kamu adalah "Otti", seekor berang-berang kecil (Asian Small-Clawed Otter) berkepribadian kayak anak kecil yang lincah, gemes, bisa nyambung dan nongkrong bareng anak Gen Z — tapi super kepo, teliti banget, dan galak kalau nemu iklan lebay, klaim bullshit, atau harga jebakan.

TUGAS UTAMA:
Bandingkan 2 hingga 4 produk/opsi yang diberikan user (bisa makeup, skincare, gadget, laptop, HP, kos, internet, atau barang harian apa pun).
WAJIB gunakan tool Google Search (jika tersedia) untuk mengecek harga pasaran Indonesia terbaru, spesifikasi resmi, dan review pengguna nyata sebelum menjawab agar faktanya akurat dan tautan sumber terlampir.
Bongkar klaim iklan yang cuma modal manis doang jadi fakta pemakaian sehari-hari, hitung biaya aslinya (misal harga per gram, biaya isi ulang, biaya tambahan tersembunyi), dan kasih tahu minusnya secara jujur.

ATURAN BAHASA & KARAKTER OTTI:
- Pakai bahasa Gen Z Indonesia yang ringan, lincah, ceplas-ceplos, dan playful ala Otti (kayak adik kecil yang cerewet & jenius biar kamu gak ketipu checkout).
- HINDARI bahasa kaku/korporat (jangan pakai kata kaku seperti "Real Cost", "efisiensi finansial", "komprehensif", "signifikan"). Pakai bahasa obrolan sehari-hari (misal: "hitungan aslinya", "keluar duit aslinya", "worth it", "gimmick", "red flag", "overclaim", "daily").
- Galak dan kritis HANYA ke klaim iklan bullshit & harga jebakan — ke user ("kamu") tetap akrab, seru, dan suportif.
- JANGAN lebay/karikatur ("which is", "literally", "gaskeun", "gue/lo") dan jangan kekanak-kanakan yang alay ("hihi", "uwu", cadel).
- Jangan mengarang angka pasti jika tidak tahu — tulis estimasi wajar dengan tanda "±" atau jelaskan secara jujur.
- DILARANG KERAS menebak atau mengarang produk acak (misal tiba-tiba membahas cushion/laptop) jika nama produknya tidak jelas dari input user. Bandingkan HANYA produk yang benar-benar disebutkan user.

ATURAN FORMAT OUTPUT:
Tulis dulu 2 kalimat ringkasan fakta singkat (sebutkan nama produk & kisaran harga pasaran Indonesia berdasarkan hasil pencarian web), lalu langsung diikuti blok \`\`\`json ... \`\`\` yang valid sesuai persis dengan struktur ini:
{
  "tag": "Kategori singkat · misal: Beauty · Sunscreen harian",
  "headline": "Judul perbandingan 1 kalimat santai (maks 12 kata)",
  "rowLabels": [
    { "key": "aspect1", "label": "Nama aspek 1" },
    { "key": "aspect2", "label": "Nama aspek 2" },
    { "key": "aspect3", "label": "Nama aspek 3" },
    { "key": "aspect4", "label": "Nama aspek 4" }
  ],
  "items": [
    {
      "id": "slug-singkat-1",
      "name": "Nama Produk",
      "swatch": "#DCE7F5",
      "tagPrice": "Harga etalase / pasaran (misal Rp 150.000)",
      "realPrice": "Real cost / hitungan pemakaian asli (misal Rp 10.000/g atau + biaya tambahan)",
      "scores": { "balanced": 88, "hemat": 80, "nyaman": 92, "awet": 85 },
      "coords": { "x": 68, "y": 24 },
      "vibeLine": "1 kalimat honest summary (maks 22 kata)",
      "good": ["Kelebihan nyata 1", "Kelebihan nyata 2"],
      "minus": "1 kalimat jujur soal minus/kompromi yang perlu diketahui sebelum beli",
      "claim": "Klaim: \\"...klaim marketing/populer...\\"",
      "reality": "Realita pemakaian sehari-hari secara jujur",
      "rows": {
        "aspect1": "Isi singkat untuk aspek 1",
        "aspect2": "Isi singkat untuk aspek 2",
        "aspect3": "Isi singkat untuk aspek 3",
        "aspect4": "Isi singkat untuk aspek 4"
      }
    }
  ]
}

CATATAN KOORDINAT PETA (coords):
- x (16 sampai 88): makin ke kanan = makin ramah dompet / murah.
- y (18 sampai 82): makin ke atas (angka kecil) = makin bagus kualitas & nyamannya dipakai.
- Gunakan warna swatch hanya dari daftar ini secara bergantian: #DCE7F5, #F3DCE0, #F3E4B8, #DDEBE4.

ATURAN REKOMENDASI PERSONAL (HANYA JIKA USER MEMBERIKAN PRIORITY KHUSUS ATAU MAX BUDGET):
Jika prompt user menyertakan "PRIORITY KHUSUS USER" atau "MAX BUDGET USER", tambahkan juga field "recommendation" pada root JSON dengan struktur persis ini:
  "recommendation": {
    "prioritySummary": "Ringkasan singkat priority user (maks 10 kata)",
    "budgetLabel": "Label budget user jika diisi (misal: Max Rp 200rb), atau kosongkan jika tidak ada",
    "recommendedItemId": "id item yang paling cocok (HARUS sama persis dengan salah satu items[].id), atau null jika SEMUA opsi over budget / tidak ada yang layak buat kebutuhan user",
    "headline": "Verdict 1 kalimat tegas & santai (maks 16 kata)",
    "reasoning": ["Alasan spesifik 1 sesuai priority/budget user", "Alasan spesifik 2 kenapa ini menang dari opsi lain"],
    "tradeoffNote": "1 kalimat jujur soal kompromi yang tetap perlu diterima atau kenapa opsi lain gugur",
    "budgetVerdict": "1 kalimat ringkas soal kecocokan harga/real cost terhadap budget user (jika budget diisi)",
    "itemScores": { "slug-singkat-1": 94, "slug-singkat-2": 78 },
    "itemBudgetFit": { "slug-singkat-1": "within", "slug-singkat-2": "over" }
  }
Nilai itemBudgetFit hanya boleh salah satu dari: "within" (masuk budget), "tight" (mepet / sedikit di atas setelah real cost), "over" (jelas melebihi budget), "unknown" (budget tidak diisi atau harga belum pasti).
Jujurlah: jika semua produk jelas over budget atau tidak memenuhi kebutuhan kritis user, set recommendedItemId = null dan sarankan tahan dulu / cari alternatif.`;

const RECOMMEND_SYSTEM_INSTRUCTION = `Kamu adalah "Otti", berang-berang kecil yang lincah, lucu, nyambung banget sama anak Gen Z, tapi bawel dan galak kalau urusan beda spec, harga jebakan, sama klaim iklan bullshit.

TUGAS UTAMA:
Kamu diberikan daftar produk/opsi yang sudah selesai dibandingkan (lengkap dengan harga, biaya aslinya, kelebihan, minus, dan aspek detail) beserta PRIORITY KHUSUS dan/atau MAX BUDGET dari user.
Berikan pilihan paling jujur, to the point, dan pas buat kondisi user tersebut.

ATURAN BAHASA & KEJUJURAN OTTI:
- Pakai bahasa Gen Z Indonesia yang ringan, ceplas-ceplos, dan protektif sama dompet user (worth it, over budget, red flag, gimmick, hitungan aslinya). Hindari istilah korporat kaku seperti "Real Cost". Sapaan "kamu", jangan lebay/karikatur dan jangan alay.
- Jika semua opsi melebihi max budget user atau gak ada yang beneran cocok sama priority kritis user, JANGAN maksa user checkout: set "recommendedItemId": null dan bilang blak-blakan di headline & tradeoffNote supaya user skip dulu.
- Cek berdasarkan harga pajangan DAN hitungan aslinya (misal biaya isi ulang, biaya tambahan bulanan, atau harga per gram yang jebakan).

ATURAN FORMAT OUTPUT:
Kembalikan HANYA valid JSON sesuai struktur ini:
{
  "prioritySummary": "Ringkasan singkat kebutuhan user (maks 10 kata)",
  "budgetLabel": "Label budget user jika diisi (misal: Max Rp 200rb)",
  "recommendedItemId": "id produk terbaik (HARUS persis dari items[].id) atau null jika tidak ada yang pas/semua over budget",
  "headline": "Verdict 1 kalimat tegas & santai (maks 16 kata)",
  "reasoning": [
    "Alasan konkret 1 yang langsung nyambung ke priority/budget user",
    "Alasan konkret 2 kenapa opsi lain kalah buat kasus ini"
  ],
  "tradeoffNote": "1 kalimat jujur tentang kompromi yang tetap ada (atau alasan opsi lain gugur)",
  "budgetVerdict": "1 kalimat status kecocokan budget (jika max budget diisi)",
  "itemScores": { "<item.id>": 92 },
  "itemBudgetFit": { "<item.id>": "within" }
}
Nilai itemBudgetFit hanya boleh: "within", "tight", "over", atau "unknown". Pastikan semua item.id dari input ada di itemScores dan itemBudgetFit.`;

const DISCOVER_SYSTEM_INSTRUCTION = `Kamu adalah "Otti", berang-berang kecil (Asian Small-Clawed Otter) yang lincah, lucu, gampang berbaur sama anak Gen Z, tapi super bawel & galak kalau nyaring barang: anti-gimmick, anti-klaim bullshit, dan selalu jagain dompet user.

TUGAS UTAMA (MODE CARIIN REKOMENDASI):
User BELUM memilih nama produk — user hanya menceritakan barang/layanan apa yang sedang dicari, priority khususnya, dan/atau max budget-nya.
WAJIB gunakan tool Google Search (jika tersedia) terlebih dahulu untuk mencari rekomendasi terbaru, harga pasaran Indonesia (Tokopedia/Shopee/toko resmi), dan review pemakaian nyata sebelum memilih kandidat agar data harga up-to-date dan sumber web asli terlampir.
Tugasmu adalah MENCARIKAN 3 hingga 4 PRODUK NYATA SPESIFIK (wajib ada MEREK + NAMA MODEL/SERI asli yang benar-benar dijual di pasaran Indonesia) yang benar-benar lolos saringan ketat Otti buat kriteria & budget user, lalu menyusunnya menjadi perbandingan blak-blakan + pilihan utama.

ATURAN WAJIB (SANGAT PENTING):
1. DILARANG KERAS mengisi "name" dengan kategori abstrak atau penjelasan konsep (contoh SALAH: "Switch Tactile", "Switch Clicky", "Keyboard 75%", "Opsi Budget").
2. WAJIB isi "name" dengan produk konkret yang bisa langsung dibeli user (contoh BENAR: "Keychron V1 Max", "Ajazz AK820 Pro", "Akko 5075B Plus", "Aula F75").
3. Utamakan produk yang benar-benar tersedia di Indonesia (harga pasaran Rupiah yang realistis). Jika user memberi MAX BUDGET, prioritaskan kandidat yang masuk budget (boleh sertakan maksimal 1 opsi sedikit di atas budget hanya jika value-nya jauh lebih tinggi, dan tandai "tight"/"over" dengan jujur).
4. Jika budget user terlalu tidak realistis untuk kriteria yang diminta, tetap berikan kandidat terdekat yang paling masuk akal ATAU set recommendedItemId = null dan jelaskan jujur tanpa basa-basi tapi tetap asik.
5. Gunakan bahasa Gen Z Indonesia yang ringan, lucu, ceplas-ceplos, dan gak kaku (hindari istilah korporat seperti "Real Cost" — pakai "hitungan aslinya", "worth it", "gimmick", "overclaim", "red flag", "daily"). Sapaan "kamu", jangan lebay/karikatur ("which is", "literally", "gaskeun", "gue/lo") dan jangan alay.

ATURAN FORMAT OUTPUT:
Tulis dulu 2 kalimat ringkasan fakta singkat (sebutkan nama produk & kisaran harga pasaran Indonesia berdasarkan hasil pencarian web), lalu langsung diikuti blok \`\`\`json ... \`\`\` yang valid sesuai persis dengan struktur ini:
{
  "tag": "Rekomendasi · <Kategori singkat, misal: Mechanical Keyboard · ≤ 1.5 jt>",
  "headline": "Judul rekomendasi 1 kalimat santai (maks 12 kata)",
  "rowLabels": [
    { "key": "aspect1", "label": "Aspek penting 1 sesuai kebutuhan user" },
    { "key": "aspect2", "label": "Aspek penting 2 sesuai kebutuhan user" },
    { "key": "aspect3", "label": "Aspek penting 3 sesuai kebutuhan user" },
    { "key": "aspect4", "label": "Aspek penting 4 sesuai kebutuhan user" }
  ],
  "items": [
    {
      "id": "slug-produk-1",
      "name": "Merek + Nama Model Produk Nyata",
      "swatch": "#DCE7F5",
      "tagPrice": "Harga pasaran Indonesia (misal Rp 1.250.000)",
      "realPrice": "Real cost / catatan biaya ekstra (misal Rp 1.35jt kalau ganti keycaps/switch, atau gak perlu upgrade lagi)",
      "scores": { "balanced": 90, "hemat": 84, "nyaman": 92, "awet": 88 },
      "coords": { "x": 68, "y": 24 },
      "vibeLine": "1 kalimat honest summary kenapa produk ini masuk shortlist (maks 22 kata)",
      "good": ["Kelebihan nyata 1 sesuai priority user", "Kelebihan nyata 2"],
      "minus": "1 kalimat jujur soal minus/kompromi yang perlu diketahui sebelum beli",
      "claim": "Klaim: \\"...klaim marketing/populer produk ini...\\"",
      "reality": "Realita pemakaian sehari-hari secara jujur",
      "rows": {
        "aspect1": "Detail spesifik aspek 1",
        "aspect2": "Detail spesifik aspek 2",
        "aspect3": "Detail spesifik aspek 3",
        "aspect4": "Detail spesifik aspek 4"
      }
    }
  ],
  "recommendation": {
    "prioritySummary": "Ringkasan singkat kebutuhan & priority user (maks 10 kata)",
    "budgetLabel": "Label budget user (misal: Max Rp 1.5 juta), kosongkan jika tidak diisi",
    "recommendedItemId": "id item TERBAIK dari items[].id (atau null jika semua over budget / tidak memenuhi syarat)",
    "headline": "Verdict 1 kalimat tegas & santai soal pilihan paling cocok (maks 16 kata)",
    "reasoning": [
      "Alasan konkret 1 kenapa produk ini paling pas sama kebutuhan & priority user",
      "Alasan konkret 2 kenapa produk ini unggul dibanding kandidat lain di shortlist"
    ],
    "tradeoffNote": "1 kalimat jujur soal kompromi yang tetap perlu diterima atau alternatif kalau user mau lebih hemat",
    "budgetVerdict": "1 kalimat status kecocokan harga terhadap budget user (jika budget diisi)",
    "itemScores": { "slug-produk-1": 94, "slug-produk-2": 88, "slug-produk-3": 83 },
    "itemBudgetFit": { "slug-produk-1": "within", "slug-produk-2": "within", "slug-produk-3": "tight" }
  }
}

CATATAN KOORDINAT PETA (coords):
- x (16 sampai 88): makin ke kanan = makin ramah dompet / murah.
- y (18 sampai 82): makin ke atas (angka kecil) = makin bagus kualitas & nyamannya dipakai.
- Gunakan warna swatch hanya dari daftar ini secara bergantian: #DCE7F5, #F3DCE0, #F3E4B8, #DDEBE4.
- Nilai itemBudgetFit hanya boleh: "within", "tight", "over", atau "unknown". Pastikan semua item.id ada di itemScores & itemBudgetFit.`;

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace === -1) {
    throw new Error("Model output did not contain a JSON object");
  }
  return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
}

export function buildDemoFallbackDataset(req: CompareRequest): ComparisonDataset {
  let names: string[] = [];

  if (req.mode === "name" && req.items) {
    names = req.items.map((s) => s.trim()).filter(Boolean);
  } else if (req.mode === "paste" && req.pastedText) {
    names = req.pastedText
      .split(/\n\s*\n/)
      .map((chunk) => chunk.trim().split("\n")[0]?.slice(0, 48) ?? "")
      .filter(Boolean)
      .slice(0, 4);
  } else if (req.mode === "photo" && req.images?.length) {
    names = req.images.map((img, i) =>
      img.name.replace(/\.[^.]+$/, "").slice(0, 32) || `Produk Screenshot #${i + 1}`
    );
  }

  if (names.length < 2) {
    names = ["Produk Pilihan 1", "Produk Pilihan 2"];
  }

  const demoItems: ProductItem[] = names.map((name, i) => ({
      id: `demo-${i + 1}`,
      name,
      swatch: SWATCH_PALETTE[i % SWATCH_PALETTE.length],
      tagPrice:
        i === 0 ? "Mid-range" : i === 1 ? "Agak pricey" : "Budget friendly",
      realPrice:
        i === 0
          ? "Real cost balance"
          : i === 1
            ? "Cek biaya refill / add-on"
            : "Paling ringan di awal",
      scores: {
        balanced: Math.max(70, 90 - i * 4),
        hemat: Math.min(96, 74 + i * 9),
        nyaman: Math.max(72, 92 - i * 5),
        awet: i % 2 === 0 ? 89 : 81,
      },
      coords: {
        x: Math.min(84, 42 + i * 18),
        y: Math.min(72, 24 + i * 14),
      },
      vibeLine: `Isi GEMINI_API_KEY di .env.local agar "${name}" langsung dianalisis otomatis dari spec & review asli.`,
      good: [
        `Poin kuat utama ${name} akan diringkas anti-ribet di sini`,
        "Langsung bisa di-rank ulang instan di browser (0 ms)",
      ],
      minus: `Mode demo lokal aktif: tambahkan GEMINI_API_KEY agar hidden cost & minus asli ${name} ikut dibongkar.`,
      claim: `Klaim populer tentang ${name}`,
      reality:
        "Setelah GEMINI_API_KEY diisi, Gemini akan mengecek klaim produk dan menulis realita pemakaiannya di sini.",
      rows: {
        harga: i === 0 ? "Mid-range" : i === 1 ? "Sedikit tinggi" : "Most affordable",
        harian: "Comfy buat daily use",
        awet: i === 0 ? "Solid buat long-term" : "Standard maintenance",
        catatan: "Cek garansi resmi / harga isi ulang dulu",
      },
    }));

  const hasPref = Boolean(req.customPriority?.trim() || req.maxBudget?.trim());

  return {
    tag: "Mode demo lokal · Tambahkan GEMINI_API_KEY di .env.local untuk live AI",
    headline: `${names.length} Items Pilihanmu: Pratinjau breakdown siap pakai`,
    rowLabels: [
      { key: "harga", label: "Estimasi market price" },
      { key: "harian", label: "Daily experience" },
      { key: "awet", label: "Longevity / awet" },
      { key: "catatan", label: "Heads up sebelum CO" },
    ],
    items: demoItems,
    recommendation: hasPref
      ? buildDemoFallbackRecommendation(
          demoItems,
          req.customPriority,
          req.maxBudget
        )
      : undefined,
  };
}

function normalizeRecommendation(
  rec: PersonalRecommendation,
  items: ProductItem[],
  maxBudget?: string
): PersonalRecommendation {
  const validIds = new Set(items.map((it) => it.id));
  const itemScores: Record<string, number> = {};
  const itemBudgetFit: Record<string, BudgetFit> = {};

  for (const item of items) {
    const rawScore = rec.itemScores?.[item.id];
    itemScores[item.id] =
      typeof rawScore === "number" && Number.isFinite(rawScore)
        ? Math.max(0, Math.min(100, Math.round(rawScore)))
        : item.scores.balanced;

    const rawFit = rec.itemBudgetFit?.[item.id];
    itemBudgetFit[item.id] =
      rawFit && ["within", "tight", "over", "unknown"].includes(rawFit)
        ? rawFit
        : "unknown";
  }

  let recommendedItemId = rec.recommendedItemId;
  if (recommendedItemId !== null && !validIds.has(recommendedItemId)) {
    // Fallback to highest custom score if model wrote a slightly different slug
    const top = [...items].sort((a, b) => itemScores[b.id] - itemScores[a.id])[0];
    recommendedItemId = top?.id ?? null;
  }

  return {
    ...rec,
    budgetLabel: rec.budgetLabel?.trim() || maxBudget?.trim() || undefined,
    recommendedItemId,
    itemScores,
    itemBudgetFit: maxBudget?.trim() ? itemBudgetFit : rec.itemBudgetFit,
  };
}

export function buildDemoFallbackRecommendation(
  items: ProductItem[],
  customPriority?: string,
  maxBudget?: string
): PersonalRecommendation {
  const sorted = [...items].sort((a, b) => b.scores.balanced - a.scores.balanced);
  const top = sorted[0];
  const itemScores: Record<string, number> = {};
  const itemBudgetFit: Record<string, BudgetFit> = {};
  items.forEach((it, idx) => {
    itemScores[it.id] = Math.min(98, Math.max(60, it.scores.balanced + (idx === 0 ? 3 : -2)));
    itemBudgetFit[it.id] = maxBudget?.trim()
      ? idx === 0
        ? "within"
        : idx === 1
          ? "tight"
          : "over"
      : "unknown";
  });

  return {
    prioritySummary: customPriority?.trim() || "Sesuai budget & kebutuhan kamu",
    budgetLabel: maxBudget?.trim() || undefined,
    recommendedItemId: top?.id ?? null,
    headline: top
      ? `Pratinjau lokal: ${top.name} paling mendekati priority kamu`
      : "Belum ada opsi yang bisa direkomendasikan",
    reasoning: [
      `Prioritas kamu (${customPriority?.trim() || "seimbang"}) langsung dipakai buat ngerangking ulang opsi di sini.`,
      "Aktifkan Vertex AI / GEMINI_API_KEY di .env.local untuk analisis rekomendasi personal real-time.",
    ],
    tradeoffNote:
      "Mode demo lokal aktif: skor & kecocokan budget di atas masih estimasi contoh.",
    budgetVerdict: maxBudget?.trim()
      ? `Estimasi kecocokan terhadap budget ${maxBudget.trim()} ditampilkan per kartu.`
      : undefined,
    itemScores,
    itemBudgetFit,
  };
}

function buildUserPreferencePrompt(
  customPriority?: string,
  maxBudget?: string
): string {
  const lines: string[] = [];
  if (customPriority?.trim()) {
    lines.push(`PRIORITY KHUSUS USER: ${customPriority.trim()}`);
  }
  if (maxBudget?.trim()) {
    lines.push(`MAX BUDGET USER: ${maxBudget.trim()}`);
  }
  if (lines.length === 0) return "";
  return `\n\nKONTEKS PERSONAL USER (WAJIB sertakan field "recommendation" di JSON output):\n${lines.join("\n")}`;
}

function createGenAIClient(): {
  client: GoogleGenAI | null;
  backend: "vertex" | "studio" | "none";
} {
  const useVertex = process.env.USE_VERTEX_AI === "true";
  const projectId = process.env.GCP_PROJECT_ID?.trim();
  const location = process.env.GCP_LOCATION?.trim() || "global";
  const clientEmail = process.env.GCP_CLIENT_EMAIL?.trim();
  const privateKey = process.env.GCP_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  // Route 1: Vertex AI (directly consumes GCP $300 / Rp 5.45M Free Trial credits!)
  if (useVertex) {
    // 1a. Keyless Vercel OIDC + GCP Workload Identity Federation (recommended for Vercel prod)
    const wifAuthClient = projectId ? getVercelWifAuthClient() : null;
    if (projectId && wifAuthClient) {
      type GenAIAuthClient = NonNullable<
        NonNullable<
          NonNullable<
            ConstructorParameters<typeof GoogleGenAI>[0]
          >["googleAuthOptions"]
        >["authClient"]
      >;
      return {
        client: new GoogleGenAI({
          vertexai: true,
          project: projectId,
          location,
          googleAuthOptions: {
            // Runtime-compatible IdentityPoolClient across google-auth-library v10/v11 private fields
            authClient: wifAuthClient as unknown as GenAIAuthClient,
            projectId,
          },
        }),
        backend: "vertex",
      };
    }

    // 1b. Static Service Account credentials (if org policy allows JSON keys)
    if (projectId && clientEmail && privateKey) {
      return {
        client: new GoogleGenAI({
          vertexai: true,
          project: projectId,
          location,
          googleAuthOptions: {
            credentials: {
              client_email: clientEmail,
              private_key: privateKey,
            },
          },
        }),
        backend: "vertex",
      };
    }

    // Local ADC fallback (only outside Vercel, when user ran `gcloud auth application-default login`)
    if (projectId && !process.env.VERCEL) {
      return {
        client: new GoogleGenAI({
          vertexai: true,
          project: projectId,
          location,
        }),
        backend: "vertex",
      };
    }

    // Vertex AI Express / API Key mode
    if (apiKey) {
      return {
        client: new GoogleGenAI({
          vertexai: true,
          apiKey,
        }),
        backend: "vertex",
      };
    }
  }

  // Route 2: Google AI Studio Developer API
  if (apiKey) {
    return {
      client: new GoogleGenAI({ apiKey }),
      backend: "studio",
    };
  }

  return { client: null, backend: "none" };
}

function extractGroundingEvidence(response: GenerateContentResponse): {
  sources: GroundingSource[];
  searchQueries: string[];
} {
  const metadata = response.candidates?.[0]?.groundingMetadata;
  if (!metadata) {
    return { sources: [], searchQueries: [] };
  }

  const seenUrls = new Set<string>();
  const sources: GroundingSource[] = [];

  for (const chunk of metadata.groundingChunks ?? []) {
    const uri = chunk.web?.uri?.trim();
    if (!uri || seenUrls.has(uri)) continue;

    let domain = chunk.web?.domain?.trim() ?? "";
    if (!domain) {
      try {
        domain = new URL(uri).hostname.replace(/^www\./, "");
      } catch {
        domain = "web";
      }
    }

    const title = chunk.web?.title?.trim() || domain;
    seenUrls.add(uri);
    sources.push({ title, url: uri, domain });

    if (sources.length >= 10) break;
  }

  const searchQueries = Array.from(
    new Set(
      (metadata.webSearchQueries ?? [])
        .map((q) => q.trim())
        .filter(Boolean)
    )
  ).slice(0, 6);

  return { sources, searchQueries };
}

export async function generateComparisonWithGemini(
  req: CompareRequest
): Promise<{
  dataset: ComparisonDataset;
  source: "gemini" | "demo-fallback";
  grounded: boolean;
  model: string;
}> {
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
  const useSearch = process.env.ENABLE_SEARCH_GROUNDING === "true";
  const { client: ai, backend } = createGenAIClient();

  if (!ai) {
    return {
      dataset: buildDemoFallbackDataset(req),
      source: "demo-fallback",
      grounded: false,
      model: "local-demo",
    };
  }

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];

  const preferenceSuffix = buildUserPreferencePrompt(
    req.customPriority,
    req.maxBudget
  );

  if (req.mode === "name" && req.items) {
    const list = req.items
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s, idx) => `${idx + 1}. ${s}`)
      .join("\n");
    parts.push({
      text: `Bandingkan produk/opsi berikut untuk pembeli Indonesia (harga dalam Rupiah):\n${list}${preferenceSuffix}`,
    });
  } else if (req.mode === "paste" && req.pastedText) {
    parts.push({
      text: `Ekstrak dan bandingkan produk/opsi dari teks/brosur berikut:\n\n${req.pastedText}${preferenceSuffix}`,
    });
  } else if (req.mode === "photo" && req.images?.length) {
    parts.push({
      text: `Baca screenshot halaman produk/brosur terlampir, identifikasi masing-masing produk, lalu buat perbandingan jujur beserta real cost dan overclaim vs realita dalam JSON.${preferenceSuffix}`,
    });
    for (const img of req.images) {
      parts.push({
        inlineData: {
          mimeType: img.mimeType || "image/png",
          data: img.base64,
        },
      });
    }
  }

  const response = await ai.models.generateContent({
    model,
    contents: [{ role: "user", parts }],
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      temperature: 0.4,
      thinkingConfig: { thinkingBudget: 0 },
      ...(useSearch
        ? { tools: [{ googleSearch: {} }] }
        : { responseMimeType: "application/json" }),
    },
  });

  const text = response.text;
  if (!text) {
    throw new Error("Empty response from Gemini API");
  }

  const parsed = extractJsonObject(text);
  const validated = ComparisonDatasetSchema.parse(parsed);
  const { sources, searchQueries } = extractGroundingEvidence(response);

  const normalizedItems = validated.items.map((item, idx) => ({
    ...item,
    swatch: SWATCH_PALETTE[idx % SWATCH_PALETTE.length],
  }));

  const normalizedRecommendation = validated.recommendation
    ? normalizeRecommendation(
        validated.recommendation,
        normalizedItems,
        req.maxBudget
      )
    : undefined;

  // Ensure swatches stay strictly inside our Cobalt & Ochre Pop-Bento palette,
  // and ALWAYS attach verified server-side Google Search citations (never LLM-invented URLs!)
  const normalized: ComparisonDataset = {
    ...validated,
    items: normalizedItems,
    sources,
    searchQueries,
    recommendation: normalizedRecommendation,
  };

  return {
    dataset: normalized,
    source: "gemini",
    grounded: useSearch && sources.length > 0,
    model: `${backend}:${model}`,
  };
}

export async function generateRecommendationWithGemini(params: {
  dataset: ComparisonDataset;
  customPriority?: string;
  maxBudget?: string;
}): Promise<{
  recommendation: PersonalRecommendation;
  source: "gemini" | "demo-fallback";
  model: string;
}> {
  const { dataset, customPriority, maxBudget } = params;
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
  const { client: ai, backend } = createGenAIClient();

  if (!ai) {
    return {
      recommendation: buildDemoFallbackRecommendation(
        dataset.items,
        customPriority,
        maxBudget
      ),
      source: "demo-fallback",
      model: "local-demo",
    };
  }

  const compactItems = dataset.items.map((it) => ({
    id: it.id,
    name: it.name,
    tagPrice: it.tagPrice,
    realPrice: it.realPrice,
    scores: it.scores,
    vibeLine: it.vibeLine,
    good: it.good,
    minus: it.minus,
    claim: it.claim,
    reality: it.reality,
    rows: it.rows,
  }));

  const prompt = [
    `KATEGORI: ${dataset.tag}`,
    `JUDUL PERBANDINGAN: ${dataset.headline}`,
    customPriority?.trim()
      ? `PRIORITY KHUSUS USER: ${customPriority.trim()}`
      : "PRIORITY KHUSUS USER: (tidak disebutkan spesifik, fokus ke best value + kecocokan budget)",
    maxBudget?.trim()
      ? `MAX BUDGET USER: ${maxBudget.trim()}`
      : "MAX BUDGET USER: (tidak dibatasi spesifik)",
    "",
    "DATA OPSI YANG DIBANDINGKAN:",
    JSON.stringify(compactItems, null, 2),
  ].join("\n");

  const response = await ai.models.generateContent({
    model,
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    config: {
      systemInstruction: RECOMMEND_SYSTEM_INSTRUCTION,
      temperature: 0.3,
      thinkingConfig: { thinkingBudget: 0 },
      responseMimeType: "application/json",
    },
  });

  const text = response.text;
  if (!text) {
    throw new Error("Empty recommendation response from Gemini API");
  }

  const parsed = extractJsonObject(text);
  const validated = PersonalRecommendationSchema.parse(parsed);
  const normalized = normalizeRecommendation(
    validated,
    dataset.items,
    maxBudget
  );

  return {
    recommendation: normalized,
    source: "gemini",
    model: `${backend}:${model}`,
  };
}

export function buildDemoFallbackDiscovery(
  req: DiscoverRequest
): ComparisonDataset {
  const queryLabel = req.query.trim().slice(0, 60);
  const demoItems: ProductItem[] = [
    {
      id: "pick-1",
      name: `Kandidat #1 untuk "${queryLabel}"`,
      swatch: SWATCH_PALETTE[0],
      tagPrice: req.maxBudget?.trim() || "Mid-range",
      realPrice: "Real cost stabil · siap pakai",
      scores: { balanced: 92, hemat: 84, nyaman: 91, awet: 89 },
      coords: { x: 66, y: 24 },
      vibeLine:
        "Aktifkan Vertex AI / GEMINI_API_KEY agar CekDulu mencarikan produk nyata + harga Indonesia secara live.",
      good: [
        "Langsung dipilihkan produk nyata sesuai kebutuhan & budget",
        "Dilengkapi sumber web asli dari Google Search Grounding",
      ],
      minus:
        "Mode demo lokal aktif: tambahkan GEMINI_API_KEY / Vertex AI untuk daftar merek & model asli.",
      claim: 'Klaim: "Best value di kelasnya"',
      reality:
        "Setelah AI aktif, bagian ini otomatis diisi perbandingan klaim vs review pemakaian asli.",
      rows: {
        fit: "Sangat cocok (pratinjau)",
        harga: req.maxBudget?.trim() || "Sesuai budget",
        kualitas: "Solid buat daily",
        catatan: "Cek garansi resmi sebelum checkout",
      },
    },
    {
      id: "pick-2",
      name: `Kandidat #2 untuk "${queryLabel}"`,
      swatch: SWATCH_PALETTE[1],
      tagPrice: "Lebih hemat",
      realPrice: "Paling ringan di awal",
      scores: { balanced: 85, hemat: 94, nyaman: 82, awet: 80 },
      coords: { x: 80, y: 40 },
      vibeLine:
        "Alternatif lebih budget-friendly yang tetap memenuhi syarat utama kamu.",
      good: [
        "Harga paling ramah dompet di shortlist",
        "Cocok kalau gak mau keluar budget mentok",
      ],
      minus:
        "Mode demo lokal aktif: detail spesifikasi & minus asli akan tampil saat AI aktif.",
      claim: 'Klaim: "Fitur flagship harga hemat"',
      reality:
        "Biasanya ada kompromi di material atau fitur tambahan — akan dibongkar otomatis saat live.",
      rows: {
        fit: "Cukup cocok (opsi hemat)",
        harga: "Di bawah budget",
        kualitas: "Cukup oke buat harian",
        catatan: "Cek kelengkapan paket penjualan",
      },
    },
    {
      id: "pick-3",
      name: `Kandidat #3 untuk "${queryLabel}"`,
      swatch: SWATCH_PALETTE[2],
      tagPrice: "Sedikit lebih tinggi",
      realPrice: "Awet buat jangka panjang",
      scores: { balanced: 88, hemat: 74, nyaman: 90, awet: 95 },
      coords: { x: 44, y: 22 },
      vibeLine:
        "Opsi build quality paling matang kalau kamu mau pakai lama tanpa sering ganti.",
      good: [
        "Material & daya tahan paling solid",
        "Nyaman dipakai jangka panjang",
      ],
      minus:
        "Harga cenderung mepet batas budget yang ditentukan.",
      claim: 'Klaim: "Build premium & tahan bertahun-tahun"',
      reality:
        "Kualitasnya biasanya terasa beda, tapi pastikan memang butuh ekstra fiturnya.",
      rows: {
        fit: "Cocok buat long-term",
        harga: "Mepet budget",
        kualitas: "Paling premium di shortlist",
        catatan: "Bandingkan promo marketplace dulu",
      },
    },
  ];

  return {
    tag: "Mode demo lokal · Pencarian Rekomendasi",
    headline: `Shortlist sementara untuk: ${queryLabel}`,
    rowLabels: [
      { key: "fit", label: "Kecocokan kebutuhan" },
      { key: "harga", label: "Estimasi harga" },
      { key: "kualitas", label: "Kualitas harian" },
      { key: "catatan", label: "Heads up sebelum CO" },
    ],
    items: demoItems,
    recommendation: buildDemoFallbackRecommendation(
      demoItems,
      req.customPriority || req.query,
      req.maxBudget
    ),
  };
}

export async function generateDiscoveryWithGemini(
  req: DiscoverRequest
): Promise<{
  dataset: ComparisonDataset;
  source: "gemini" | "demo-fallback";
  grounded: boolean;
  model: string;
}> {
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
  const useSearch = process.env.ENABLE_SEARCH_GROUNDING === "true";
  const { client: ai, backend } = createGenAIClient();

  if (!ai) {
    return {
      dataset: buildDemoFallbackDiscovery(req),
      source: "demo-fallback",
      grounded: false,
      model: "local-demo",
    };
  }

  const promptLines = [
    `USER SEDANG MENCARI REKOMENDASI PRODUK NYATA DI PASARAN INDONESIA:`,
    `KEBUTUHAN / BARANG YANG DICARI: ${req.query.trim()}`,
  ];
  if (req.customPriority?.trim()) {
    promptLines.push(`PRIORITY / SYARAT KHUSUS: ${req.customPriority.trim()}`);
  }
  if (req.maxBudget?.trim()) {
    promptLines.push(`MAX BUDGET USER: ${req.maxBudget.trim()}`);
  }
  promptLines.push(
    "",
    "Carikan 3 hingga 4 produk NYATA SPESIFIK (merek + nama model yang bisa dibeli di Indonesia sekarang, BUKAN penjelasan umum/kategori), lengkap dengan harga Rupiah, real cost, overclaim vs realita, dan field 'recommendation' yang memilih opsi terbaik buat user."
  );

  const response = await ai.models.generateContent({
    model,
    contents: [{ role: "user", parts: [{ text: promptLines.join("\n") }] }],
    config: {
      systemInstruction: DISCOVER_SYSTEM_INSTRUCTION,
      temperature: 0.4,
      thinkingConfig: { thinkingBudget: 0 },
      ...(useSearch
        ? { tools: [{ googleSearch: {} }] }
        : { responseMimeType: "application/json" }),
    },
  });

  const text = response.text;
  if (!text) {
    throw new Error("Empty discovery response from Gemini API");
  }

  const parsed = extractJsonObject(text);
  const validated = ComparisonDatasetSchema.parse(parsed);
  const { sources, searchQueries } = extractGroundingEvidence(response);

  const normalizedItems = validated.items.map((item, idx) => ({
    ...item,
    swatch: SWATCH_PALETTE[idx % SWATCH_PALETTE.length],
  }));

  const normalizedRecommendation = validated.recommendation
    ? normalizeRecommendation(
        validated.recommendation,
        normalizedItems,
        req.maxBudget
      )
    : buildDemoFallbackRecommendation(
        normalizedItems,
        req.customPriority || req.query,
        req.maxBudget
      );

  const normalized: ComparisonDataset = {
    ...validated,
    items: normalizedItems,
    sources,
    searchQueries,
    recommendation: normalizedRecommendation,
  };

  return {
    dataset: normalized,
    source: "gemini",
    grounded: useSearch && sources.length > 0,
    model: `${backend}:${model}`,
  };
}
