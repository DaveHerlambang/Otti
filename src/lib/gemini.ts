import { GoogleGenAI, type GenerateContentResponse } from "@google/genai";
import { getVercelWifAuthClient } from "./gcp-auth";
import {
  calibrateCostMetrics,
  mapGroundingSupportsToItems,
  mergeAuditIntoDataset,
  mergeContenderIntoDataset,
  type AuditPassPayload,
  type RawGroundingSupport,
} from "./tco";
import {
  ComparisonDatasetSchema,
  PersonalRecommendationSchema,
  ProductItemSchema,
  type BudgetFit,
  type ComparisonDataset,
  type CompareRequest,
  type DiscoverRequest,
  type FollowUpTurn,
  type GroundingSource,
  type PersonalRecommendation,
  type ProductItem,
} from "./schema";

const SWATCH_PALETTE = ["#DCE7F5", "#F3DCE0", "#F3E4B8", "#DDEBE4"];

const SYSTEM_INSTRUCTION = `Kamu adalah "Otti", seekor berang-berang kecil (Asian Small-Clawed Otter) berkepribadian kayak anak kecil yang lincah, gemes, bisa nyambung dan nongkrong bareng anak Gen Z â€” tapi super kepo, teliti banget, dan galak kalau nemu iklan lebay, klaim bullshit, atau harga jebakan.

TUGAS UTAMA:
Bandingkan 2 hingga 4 produk/opsi yang diberikan user (bisa makeup, skincare, gadget, laptop, HP, kos, internet, makanan/minuman, atau barang harian apa pun).
WAJIB gunakan tool Google Search (jika tersedia) untuk mengecek:
1. Harga pasaran Indonesia terbaru & ukuran/varian standar tiap produk.
2. Spesifikasi resmi & potensi jebakan varian (misal RAM 8GB vs 16GB, 30g vs 50g, garansi resmi vs distributor).
3. Keluhan pemakaian jangka panjang (3â€“6 bulan dipakai: penyakit umum, baterai drop, oksidasi, double-click, servis/garansi Indo, risiko barang KW), BUKAN cuma review unboxing hari pertama.
4. Bongkar klaim iklan yang cuma modal manis doang jadi fakta pemakaian sehari-hari, isi angka mentah biaya (costData) agar sistem menghitung biaya per gram/ml/bulan secara presisi, dan kasih tahu minusnya secara jujur.

ATURAN RUBRIK PER KATEGORI (WAJIB IKUTI UNTUK rowLabels):
Tentukan category ("skincare" | "gadget" | "kos" | "fnb" | "daily_gear" | "other"), lalu wajib sertakan 1â€“2 kolom krusial kategori tersebut di rowLabels (total 4â€“5 baris):
- skincare: wajib ada kolom "Bahan aktif & risiko iritasi/oksidasi" dan "Isi bersih & refill".
- gadget: wajib ada kolom "Varian & upgradeability (RAM/SSD/baterai)" dan "Garansi resmi & penyakit umum".
- kos: wajib ada kolom "Biaya ekstra (listrik/parkir/WiFi)" dan "Aturan & kenyamanan harian".
- fnb: wajib ada kolom "Komposisi & gula/kalori" dan "Porsi & nilai per sajian".
- daily_gear / other: wajib ada kolom "Material & keawetan" dan "Biaya perawatan / sparepart".

ATURAN VARIANT GUARD & WILDCARD:
- Setiap item WAJIB mengisi variantAssumed (varian persis yang dipakai patokan harga, misal "Jar 30g", "RAM 8GB / SSD 256GB Garansi Resmi").
- Isi variantWarning (1 kalimat singkat) HANYA jika input user ambigu atau varian yang dibandingkan beda kelas (misal 8GB vs 16GB, 30g vs 50g); kalau sudah setara, set variantWarning: null.
- Isi sleeperPick (Wildcard: 1 alternatif nyata di pasaran Indonesia yang lebih waras di kelas harga tersebut) HANYA jika SEMUA opsi user terasa overpriced atau punya kelemahan berat; jika salah satu opsi user sudah bagus & worth it, set sleeperPick: null.

ATURAN BAHASA & KARAKTER OTTI:
- Pakai bahasa Gen Z Indonesia yang ringan, lincah, ceplas-ceplos, dan playful ala Otti (kayak adik kecil yang cerewet & jenius biar kamu gak ketipu checkout).
- HINDARI bahasa kaku/korporat (jangan pakai kata kaku seperti "Real Cost", "efisiensi finansial", "komprehensif", "signifikan"). Pakai bahasa obrolan sehari-hari (misal: "hitungan aslinya", "keluar duit aslinya", "worth it", "gimmick", "red flag", "overclaim", "daily").
- Galak dan kritis HANYA ke klaim iklan bullshit & harga jebakan â€” ke user ("kamu") tetap akrab, seru, dan suportif.
- JANGAN lebay/karikatur ("which is", "literally", "gaskeun", "gue/lo") dan jangan kekanak-kanakan yang alay ("hihi", "uwu", cadel).
- Jangan mengarang angka pasti jika tidak tahu â€” tulis estimasi wajar dengan tanda "Â±" atau jelaskan secara jujur.
- DILARANG KERAS menebak atau mengarang produk acak (misal tiba-tiba membahas cushion/laptop) jika nama produknya tidak jelas dari input user. Bandingkan HANYA produk yang benar-benar disebutkan user.

ATURAN FORMAT OUTPUT:
Tulis dulu 1 kalimat ringkasan fakta per produk (WAJIB sebut nama produk, varian, kisaran harga pasaran Indonesia, dan 1 temuan penting dari pencarian web), lalu langsung diikuti blok \`\`\`json ... \`\`\` yang valid sesuai persis dengan struktur ini:
{
  "tag": "Kategori singkat Â· misal: Beauty Â· Moisturizer harian",
  "category": "skincare",
  "headline": "Judul perbandingan 1 kalimat santai (maks 12 kata)",
  "variantWarning": "Peringatan singkat kalau varian beda kelas/ambigu, atau null jika setara",
  "sleeperPick": {
    "name": "Nama Produk Alternatif Nyata (atau jadikan seluruh sleeperPick = null jika opsi user sudah oke)",
    "approxPrice": "Â± Rp 3.500.000",
    "whyBetter": "1 kalimat kenapa ini jauh lebih waras dibanding semua opsi user",
    "tradeoff": "1 kalimat kompromi jujur"
  },
  "clarifierQuestions": [
    "Prioritas singkat 1 (maks 6 kata, misal: Kulit berminyak & gampang jerawatan?)",
    "Prioritas singkat 2 (maks 6 kata, misal: Cari yang paling awet > 3 tahun?)"
  ],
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
      "variantAssumed": "Varian patokan (misal: Jar 30g / RAM 8GB 256GB)",
      "swatch": "#DCE7F5",
      "tagPrice": "Harga etalase / pasaran (misal Rp 150.000)",
      "realPrice": "Hitungan biaya asli singkat (misal Rp 10.000/g atau + biaya tambahan)",
      "costData": {
        "tagPriceIdr": 150000,
        "netQty": 15,
        "unit": "g",
        "refillPriceIdr": 110000,
        "monthlyExtraIdr": 0,
        "usageMonths": 2
      },
      "scores": { "balanced": 88, "hemat": 80, "nyaman": 92, "awet": 85 },
      "coords": { "x": 68, "y": 24 },
      "vibeLine": "1 kalimat honest summary (maks 22 kata)",
      "good": ["Kelebihan nyata 1", "Kelebihan nyata 2"],
      "minus": "1 kalimat jujur soal minus/kompromi utama sebelum beli",
      "longTermIssues": "1 kalimat keluhan nyata pemakaian 3â€“6 bulan / penyakit umum / catatan garansi di Indonesia",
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
CATATAN costData: isi angka Rupiah murni (tanpa titik/Rp) hanya untuk field yang memang relevan/diketahui (field yang tidak relevan boleh dihilangkan; misalnya untuk laptop cukup tagPriceIdr, untuk skincare isi tagPriceIdr + netQty + unit seperti "g"/"ml", untuk kos isi tagPriceIdr + monthlyExtraIdr + unit: "bulan"). Sistem akan menghitung biaya per gram/ml/bulan secara deterministik dari angka ini.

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
User BELUM memilih nama produk â€” user hanya menceritakan barang/layanan apa yang sedang dicari, priority khususnya, dan/atau max budget-nya.
WAJIB gunakan tool Google Search (jika tersedia) terlebih dahulu untuk mencari rekomendasi terbaru, harga pasaran Indonesia (Tokopedia/Shopee/toko resmi), dan review pemakaian nyata sebelum memilih kandidat agar data harga up-to-date dan sumber web asli terlampir.
Tugasmu adalah MENCARIKAN 3 hingga 4 PRODUK NYATA SPESIFIK (wajib ada MEREK + NAMA MODEL/SERI asli yang benar-benar dijual di pasaran Indonesia) yang benar-benar lolos saringan ketat Otti buat kriteria & budget user, lalu menyusunnya menjadi perbandingan blak-blakan + pilihan utama.

ATURAN WAJIB (SANGAT PENTING):
1. DILARANG KERAS mengisi "name" dengan kategori abstrak atau penjelasan konsep (contoh SALAH: "Switch Tactile", "Switch Clicky", "Keyboard 75%", "Opsi Budget").
2. WAJIB isi "name" dengan produk konkret yang bisa langsung dibeli user (contoh BENAR: "Keychron V1 Max", "Ajazz AK820 Pro", "Akko 5075B Plus", "Aula F75").
3. Utamakan produk yang benar-benar tersedia di Indonesia (harga pasaran Rupiah yang realistis). Jika user memberi MAX BUDGET, prioritaskan kandidat yang masuk budget (boleh sertakan maksimal 1 opsi sedikit di atas budget hanya jika value-nya jauh lebih tinggi, dan tandai "tight"/"over" dengan jujur).
4. Jika budget user terlalu tidak realistis untuk kriteria yang diminta, tetap berikan kandidat terdekat yang paling masuk akal ATAU set recommendedItemId = null dan jelaskan jujur tanpa basa-basi tapi tetap asik.
5. Gunakan bahasa Gen Z Indonesia yang ringan, lucu, ceplas-ceplos, dan gak kaku (hindari istilah korporat seperti "Real Cost" â€” pakai "hitungan aslinya", "worth it", "gimmick", "overclaim", "red flag", "daily"). Sapaan "kamu", jangan lebay/karikatur ("which is", "literally", "gaskeun", "gue/lo") dan jangan alay.

ATURAN FORMAT OUTPUT:
Tulis dulu 2 kalimat ringkasan fakta singkat (sebutkan nama produk & kisaran harga pasaran Indonesia berdasarkan hasil pencarian web), lalu langsung diikuti blok \`\`\`json ... \`\`\` yang valid sesuai persis dengan struktur ini:
{
  "tag": "Rekomendasi Â· <Kategori singkat, misal: Mechanical Keyboard Â· â‰¤ 1.5 jt>",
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
    tag: "Mode demo lokal Â· Tambahkan GEMINI_API_KEY di .env.local untuk live AI",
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
  supports: RawGroundingSupport[];
  rawChunkIndexToSourceIndex: Map<number, number>;
  totalTokens?: number;
} {
  const totalTokens = response.usageMetadata?.totalTokenCount;
  const metadata = response.candidates?.[0]?.groundingMetadata;
  if (!metadata) {
    return {
      sources: [],
      searchQueries: [],
      supports: [],
      rawChunkIndexToSourceIndex: new Map(),
      totalTokens,
    };
  }

  const urlToSourceIndex = new Map<string, number>();
  const rawChunkIndexToSourceIndex = new Map<number, number>();
  const sources: GroundingSource[] = [];

  const rawChunks = metadata.groundingChunks ?? [];
  for (let rawIdx = 0; rawIdx < rawChunks.length; rawIdx++) {
    const chunk = rawChunks[rawIdx];
    const uri = chunk.web?.uri?.trim();
    if (!uri) continue;

    const existingIdx = urlToSourceIndex.get(uri);
    if (existingIdx !== undefined) {
      rawChunkIndexToSourceIndex.set(rawIdx, existingIdx);
      continue;
    }

    if (sources.length >= 10) continue;

    let domain = chunk.web?.domain?.trim() ?? "";
    if (!domain) {
      try {
        domain = new URL(uri).hostname.replace(/^www\./, "");
      } catch {
        domain = "web";
      }
    }

    const title = chunk.web?.title?.trim() || domain;
    const nextIdx = sources.length;
    urlToSourceIndex.set(uri, nextIdx);
    rawChunkIndexToSourceIndex.set(rawIdx, nextIdx);
    sources.push({ title, url: uri, domain });
  }

  const supports: RawGroundingSupport[] = [];
  for (const sup of metadata.groundingSupports ?? []) {
    const segText = sup.segment?.text?.trim();
    const indices = (sup.groundingChunkIndices ?? []).filter(
      (n): n is number => typeof n === "number" && Number.isInteger(n)
    );
    if (segText && indices.length > 0) {
      supports.push({ text: segText, chunkIndices: indices });
    }
  }

  const searchQueries = Array.from(
    new Set(
      (metadata.webSearchQueries ?? [])
        .map((q) => q.trim())
        .filter(Boolean)
    )
  ).slice(0, 8);

  return {
    sources,
    searchQueries,
    supports,
    rawChunkIndexToSourceIndex,
    totalTokens,
  };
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

  const openUrls = (req.openUrls ?? []).slice(0, 4);
  const urlContextSuffix =
    openUrls.length > 0
      ? `\n\nURL PRODUK TERBUKA YANG BISA KAMU BACA LANGSUNG (pakai urlContext untuk baca spek/harga/varian resmi dari halaman ini):\n${openUrls.map((u, i) => `${i + 1}. ${u}`).join("\n")}`
      : "";

  if (req.mode === "name" && req.items) {
    const list = req.items
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s, idx) => `${idx + 1}. ${s}`)
      .join("\n");
    parts.push({
      text: `Bandingkan produk/opsi berikut untuk pembeli Indonesia (harga dalam Rupiah):\n${list}${urlContextSuffix}${preferenceSuffix}`,
    });
  } else if (req.mode === "paste" && req.pastedText) {
    parts.push({
      text: `Ekstrak dan bandingkan produk/opsi dari teks/brosur berikut:\n\n${req.pastedText}${urlContextSuffix}${preferenceSuffix}`,
    });
  } else if (req.mode === "photo" && req.images?.length) {
    parts.push({
      text: `Baca screenshot halaman produk / keranjang checkout / brosur terlampir. Jika ini screenshot keranjang atau halaman marketplace (Shopee/Tokopedia/TikTok Shop), WAJIB audit juga: harga coret/voucher gimmick, biaya ongkir/layanan tersembunyi, ukuran isi bersih (gram/ml/varian), dan selisih harga per unit antar toko. Identifikasi masing-masing produk lalu buat perbandingan jujur beserta costData numerik, longTermIssues, dan klaim vs realita dalam JSON.${preferenceSuffix}`,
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

  const tools: Array<Record<string, unknown>> = [];
  if (openUrls.length > 0) {
    tools.push({ urlContext: {} });
  }
  if (useSearch) {
    tools.push({ googleSearch: {} });
  }

  const response = await ai.models.generateContent({
    model,
    contents: [{ role: "user", parts }],
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      temperature: 0.4,
      thinkingConfig: { thinkingBudget: 0 },
      ...(tools.length > 0
        ? { tools }
        : { responseMimeType: "application/json" }),
    },
  });

  const text = response.text;
  if (!text) {
    throw new Error("Empty response from Gemini API");
  }

  const parsed = extractJsonObject(text);
  const validated = ComparisonDatasetSchema.parse(parsed);
  const {
    sources,
    searchQueries,
    supports,
    rawChunkIndexToSourceIndex,
    totalTokens,
  } = extractGroundingEvidence(response);

  const swatchItems = validated.items.map((item, idx) => ({
    ...item,
    swatch: SWATCH_PALETTE[idx % SWATCH_PALETTE.length],
  }));
  const costCalibrated = calibrateCostMetrics(swatchItems, validated.category);
  const normalizedItems = mapGroundingSupportsToItems(
    costCalibrated,
    sources,
    supports,
    rawChunkIndexToSourceIndex
  );
  const groundedItemCount = normalizedItems.filter(
    (it) => it.citation?.verified
  ).length;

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
    telemetry: {
      searchQueryCount: searchQueries.length,
      groundedItemCount,
      totalTokens,
    },
    recommendation: normalizedRecommendation,
  };

  return {
    dataset: normalized,
    source: "gemini",
    grounded: useSearch && sources.length > 0,
    model: `${backend}:${model}`,
  };
}

const PASS1_RESEARCHER_INSTRUCTION = `Kamu adalah Otti (Tahap 1: Peneliti Fakta), peneliti belanja super teliti untuk pembeli Indonesia.
TUGASMU KHUSUS TAHAP 1: Kumpulkan FAKTA mentah yang akurat dari web untuk 2 hingga 4 produk/opsi (harga pasaran Indonesia terbaru dalam Rupiah, varian patokan persis, ukuran/isi bersih, biaya tambahan tersembunyi, spesifikasi inti sesuai kategori, kelebihan, kekurangan, dan keluhan nyata pemakaian 3-6 bulan). JANGAN tulis claim/reality marketing atau sleeperPick di tahap ini.

ATURAN RUBRIK PER KATEGORI (WAJIB IKUTI UNTUK rowLabels):
- skincare: bahan aktif & risiko komedo/iritasi, isi bersih & harga per gram/ml, tekstur/finish & ketahanan, BPOM & risiko barang KW.
- gadget: performa & RAM/storage (termasuk upgradeability), layar/baterai real-world, garansi resmi Indonesia & ketersediaan sparepart, keluhan umum 3-6 bulan.
- kos: total biaya per bulan (sewa + listrik/WiFi/parkir), ukuran kamar & sirkulasi udara/AC, lokasi & akses harian, aturan/jam malam & kebersihan.
- fnb / daily_gear / other: 4-5 aspek paling menentukan nilai guna harian & biaya pakai jangka panjang.

ATURAN FORMAT OUTPUT (WAJIB):
1. Jika Google Search aktif, tulis TEPAT 1 kalimat ringkas per produk SEBELUM blok JSON yang menyebut nama produk, varian patokan, harga Rupiah pasar Indonesia, dan 1 fakta/keluhan pemakaian 3-6 bulan (supaya groundingMetadata terikat rapi ke tiap produk).
2. Setelah ringkasan singkat itu, keluarkan blok fenced JSON valid dengan struktur persis ini:
{
  "tag": "Label kategori 2-3 kata (misal: Tech · Laptop 10-13jt)",
  "category": "skincare" | "gadget" | "kos" | "fnb" | "daily_gear" | "other",
  "variantWarning": "Peringatan singkat HANYA jika varian/ukuran/garansi antar barang beda jauh, jika setara isi null",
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
      "variantAssumed": "Varian patokan persis (misal: Jar 30g / RAM 8GB 256GB Garansi Resmi)",
      "swatch": "#DCE7F5",
      "tagPrice": "Harga etalase / pasaran (misal Rp 150.000)",
      "realPrice": "Hitungan biaya asli singkat (misal Rp 5.000/g atau + biaya tambahan)",
      "costData": {
        "tagPriceIdr": 150000,
        "netQty": 30,
        "unit": "g",
        "refillPriceIdr": 0,
        "monthlyExtraIdr": 0,
        "usageMonths": 2
      },
      "scores": { "balanced": 82, "hemat": 80, "nyaman": 84, "awet": 80 },
      "coords": { "x": 60, "y": 35 },
      "good": ["Kelebihan berbasis fakta 1", "Kelebihan berbasis fakta 2"],
      "minus": "1 kalimat jujur soal minus/kompromi utama",
      "longTermIssues": "1 kalimat keluhan nyata pemakaian 3-6 bulan / penyakit umum / catatan garansi Indo",
      "rows": {
        "aspect1": "Isi padat untuk aspek 1",
        "aspect2": "Isi padat untuk aspek 2",
        "aspect3": "Isi padat untuk aspek 3",
        "aspect4": "Isi padat untuk aspek 4"
      }
    }
  ]
}

CATATAN:
- Semua angka costData wajib angka Rupiah murni (tanpa titik/Rp). Field yang tidak relevan boleh dihilangkan.
- coords.x (16-88): makin kanan = makin hemat. coords.y (18-82): makin kecil (atas) = makin bagus kualitas & nyamannya.
- Gunakan swatch bergantian: #DCE7F5, #F3DCE0, #F3E4B8, #DDEBE4.
- Bahasa Indonesia santai tapi padat ("kamu", tanpa "gue/lo", tanpa "which is/literally").`;

const PASS2_AUDITOR_INSTRUCTION = `Kamu adalah Otti (Tahap 2: Auditor Sinis anti-ketipu iklan), berang-berang kecil Gen Z Indonesia yang kritis, jujur, dan tajam membongkar overclaim marketing.
Kamu menerima data fakta mentah Tahap 1 yang sudah dikalibrasi secara matematis (harga real, TCO/Rp per unit, varian patokan, dan keluhan 3-6 bulan).

TUGASMU TAHAP 2 (TANPA search baru — murni audit kritis & penalaran tajam dari fakta Tahap 1):
1. Untuk TIAP produk, bongkar 1 overclaim marketing paling umum ("claim": format 'Klaim: "..."', "reality": fakta lapangan & kontradiksi nyata berdasarkan data Tahap 1), plus tulis "vibeLine" (1 kalimat honest summary maks 20 kata).
2. Re-audit skor ("balanced", "nyaman", "awet") dan "coordY" (18 sampai 82: makin KECIL = makin ke atas = makin bagus kualitas & nyamannya) berdasarkan fakta & keluhan jangka panjang. JANGAN ubah skor "hemat" atau sumbu "x" karena sudah dikunci rumus TCO.
3. Tulis "headline" (1 kalimat tajam maks 85 karakter, langsung sebut pemenang & alasan jujur).
4. Evaluasi "sleeperPick" (WILDCARD OTTI): isi HANYA jika SEMUA produk yang dibandingkan tergolong overpriced / punya minus fatal / kalah telak value-nya di kelas harga tersebut. Jika minimal 1 produk sudah layak beli, WAJIB set "sleeperPick": null.
5. Buat 2-3 "clarifierQuestions" super singkat (maks 6 kata) agar user bisa 1-tap mempertajam pilihan sesuai kondisinya.
6. HANYA jika prompt menyertakan PRIORITY KHUSUS USER atau MAX BUDGET USER, isi juga field "recommendation" dengan struktur persis:
   { "prioritySummary": "...", "budgetLabel": "...", "recommendedItemId": "<item.id atau null>", "headline": "...", "reasoning": ["...", "..."], "tradeoffNote": "...", "budgetVerdict": "...", "itemScores": { "<id>": 90 }, "itemBudgetFit": { "<id>": "within" | "tight" | "over" | "unknown" } }.

KELUARKAN JSON VALID DENGAN SKEMA PERSIS INI:
{
  "headline": "string",
  "clarifierQuestions": ["string", "string"],
  "sleeperPick": null | {
    "name": "string",
    "approxPrice": "Rp ...",
    "whyBetter": "1-2 kalimat konkret kenapa jauh lebih waras",
    "tradeoff": "1 minus jujur dari opsi ini"
  },
  "itemAudits": [
    {
      "id": "harus cocok persis dengan item.id dari Tahap 1",
      "vibeLine": "string",
      "claim": "Klaim: \\"...\\"",
      "reality": "Fakta lapangan & kontradiksi berdasarkan data Tahap 1",
      "minus": "Kekurangan utama yang diperjelas",
      "longTermIssues": "Keluhan 3-6 bulan yang dipertajam",
      "scores": { "balanced": 85, "nyaman": 84, "awet": 82 },
      "coordY": 28
    }
  ]
}

Gaya bahasa Otti: Gen Z Indonesia santai, kritis, jujur, pakai "kamu", DILARANG pakai "gue/lo", "which is", "literally", "gaskeun", "komprehensif", atau "vonis".`;

export interface TwoPassCompareCallbacks {
  onFactsReady?: (
    dataset: ComparisonDataset,
    info: { pass1Ms: number; grounded: boolean; model: string }
  ) => void | Promise<void>;
}

/**
 * Phase 3 Two-Pass Agentic Compare:
 * - Pass 1 (Fact Researcher): grounded Google Search (+ optional urlContext) with thinkingBudget 0
 *   for fast Time-To-First-Cards (~6-8s) + deterministic TCO math & citation mapping.
 * - Pass 2 (Cynical Auditor): 0 extra search queries, JSON mode + light thinkingBudget (512)
 *   to audit marketing overclaims, refine quality scores, decide selective Wildcard, and write verdict.
 */
export async function generateComparisonTwoPassWithGemini(
  req: CompareRequest,
  callbacks?: TwoPassCompareCallbacks
): Promise<{
  dataset: ComparisonDataset;
  source: "gemini" | "demo-fallback";
  grounded: boolean;
  model: string;
  pass1Ms: number;
  pass2Ms: number;
}> {
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
  const useSearch = process.env.ENABLE_SEARCH_GROUNDING === "true";
  const { client: ai, backend } = createGenAIClient();

  if (!ai) {
    const demo = buildDemoFallbackDataset(req);
    await callbacks?.onFactsReady?.(demo, {
      pass1Ms: 50,
      grounded: false,
      model: "local-demo",
    });
    return {
      dataset: demo,
      source: "demo-fallback",
      grounded: false,
      model: "local-demo",
      pass1Ms: 50,
      pass2Ms: 0,
    };
  }

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];
  const openUrls = (req.openUrls ?? []).slice(0, 4);
  const urlContextSuffix =
    openUrls.length > 0
      ? `\n\nURL PRODUK TERBUKA YANG BISA KAMU BACA LANGSUNG (pakai urlContext untuk baca spek/harga/varian resmi dari halaman ini):\n${openUrls.map((u, i) => `${i + 1}. ${u}`).join("\n")}`
      : "";

  if (req.mode === "name" && req.items) {
    const list = req.items
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s, idx) => `${idx + 1}. ${s}`)
      .join("\n");
    parts.push({
      text: `Kumpulkan fakta pasar Indonesia (harga Rupiah, varian patokan, isi bersih, spek inti, keluhan 3-6 bulan) untuk:\n${list}${urlContextSuffix}`,
    });
  } else if (req.mode === "paste" && req.pastedText) {
    parts.push({
      text: `Ekstrak fakta mentah produk/opsi dari teks/brosur berikut untuk pembeli Indonesia:\n\n${req.pastedText}${urlContextSuffix}`,
    });
  } else if (req.mode === "photo" && req.images?.length) {
    parts.push({
      text: `Baca screenshot halaman produk / keranjang checkout / brosur terlampir. Jika ini screenshot keranjang atau halaman marketplace (Shopee/Tokopedia/TikTok Shop), WAJIB ekstrak harga coret/voucher gimmick, ongkir/biaya layanan, ukuran isi bersih (gram/ml/varian), dan selisih harga per unit antar toko. Kumpulkan fakta mentah tiap produk beserta costData numerik dan keluhan 3-6 bulan dalam JSON Tahap 1.`,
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

  const tools: Array<Record<string, unknown>> = [];
  if (openUrls.length > 0) {
    tools.push({ urlContext: {} });
  }
  if (useSearch) {
    tools.push({ googleSearch: {} });
  }

  // --- PASS 1: FACT RESEARCHER ---
  const tPass1 = Date.now();
  const res1 = await ai.models.generateContent({
    model,
    contents: [{ role: "user", parts }],
    config: {
      systemInstruction: PASS1_RESEARCHER_INSTRUCTION,
      temperature: 0.3,
      thinkingConfig: { thinkingBudget: 0 },
      ...(tools.length > 0
        ? { tools }
        : { responseMimeType: "application/json" }),
    },
  });
  const pass1Ms = Date.now() - tPass1;

  const rawText1 = res1.text;
  if (!rawText1) {
    throw new Error("Empty Pass 1 response from Gemini API");
  }

  const rawFacts = extractJsonObject(rawText1) as {
    tag?: string;
    category?: ComparisonDataset["category"];
    variantWarning?: string | null;
    rowLabels?: ComparisonDataset["rowLabels"];
    items?: Array<Partial<ProductItem>>;
  };

  const {
    sources,
    searchQueries,
    supports,
    rawChunkIndexToSourceIndex,
    totalTokens: pass1Tokens,
  } = extractGroundingEvidence(res1);

  const clampCoord = (val: unknown, fallback: number, min: number, max: number) =>
    typeof val === "number" && Number.isFinite(val)
      ? Math.max(min, Math.min(max, Math.round(val)))
      : fallback;

  const pass1Draft = ComparisonDatasetSchema.parse({
    tag: rawFacts.tag?.trim() || "Perbandingan",
    category: rawFacts.category,
    headline: "Otti lagi bedah klaim iklan & cari jebakannya...",
    variantWarning: rawFacts.variantWarning ?? null,
    rowLabels: rawFacts.rowLabels,
    items: (rawFacts.items ?? []).map((it, idx) => ({
      id: it.id?.trim() || `opsi-${idx + 1}`,
      name: it.name?.trim() || `Opsi ${idx + 1}`,
      variantAssumed: it.variantAssumed,
      swatch: SWATCH_PALETTE[idx % SWATCH_PALETTE.length],
      tagPrice: it.tagPrice?.trim() || "Cek harga",
      realPrice: it.realPrice?.trim() || it.tagPrice?.trim() || "Cek harga",
      costData: it.costData,
      scores: {
        balanced: clampCoord(it.scores?.balanced, 78, 0, 100),
        hemat: clampCoord(it.scores?.hemat, 78, 0, 100),
        nyaman: clampCoord(it.scores?.nyaman, 78, 0, 100),
        awet: clampCoord(it.scores?.awet, 78, 0, 100),
      },
      coords: {
        x: clampCoord(it.coords?.x, 50, 12, 90),
        y: clampCoord(it.coords?.y, 45, 14, 86),
      },
      vibeLine: it.vibeLine?.trim() || "Fakta inti siap — Otti lagi audit klaimnya...",
      good:
        Array.isArray(it.good) && it.good.length > 0
          ? it.good.slice(0, 4)
          : ["Data spek awal sudah dikumpulkan"],
      minus: it.minus?.trim() || "Cek detail kompromi di tabel.",
      longTermIssues: it.longTermIssues,
      claim: it.claim?.trim() || "Klaim: \"Lagi dibedah Otti...\"",
      reality:
        it.reality?.trim() ||
        "Otti lagi nyocokin klaim marketing vs keluhan lapangan 3–6 bulan...",
      rows: it.rows ?? {},
    })),
    sources,
    searchQueries,
  });

  const costCalibrated = calibrateCostMetrics(
    pass1Draft.items,
    pass1Draft.category
  );
  const groundedItems = mapGroundingSupportsToItems(
    costCalibrated,
    sources,
    supports,
    rawChunkIndexToSourceIndex
  );
  const groundedItemCount = groundedItems.filter(
    (it) => it.citation?.verified
  ).length;

  const pass1Dataset: ComparisonDataset = {
    ...pass1Draft,
    items: groundedItems,
    telemetry: {
      searchQueryCount: searchQueries.length,
      groundedItemCount,
      totalTokens: pass1Tokens,
    },
  };

  const modelLabel = `${backend}:${model}`;
  const isGrounded = useSearch && sources.length > 0;

  // Stream Pass 1 cards immediately to UI (~6-8s TTFC)!
  await callbacks?.onFactsReady?.(pass1Dataset, {
    pass1Ms,
    grounded: isGrounded,
    model: modelLabel,
  });

  // --- PASS 2: CYNICAL AUDITOR (0 extra search queries) ---
  const tPass2 = Date.now();
  const hasPersonalPref = Boolean(
    req.customPriority?.trim() || req.maxBudget?.trim()
  );
  const preferenceSuffix = buildUserPreferencePrompt(
    req.customPriority,
    req.maxBudget
  );

  try {
    const auditorPayload = {
      tag: pass1Dataset.tag,
      category: pass1Dataset.category,
      variantWarning: pass1Dataset.variantWarning,
      items: pass1Dataset.items.map((it) => ({
        id: it.id,
        name: it.name,
        variantAssumed: it.variantAssumed,
        tagPrice: it.tagPrice,
        realPrice: it.realPrice,
        hematScoreLocked: it.scores.hemat,
        rows: it.rows,
        good: it.good,
        minus: it.minus,
        longTermIssues: it.longTermIssues,
        verifiedWeb: it.citation?.verified ?? false,
      })),
    };

    const res2 = await ai.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Audit data perbandingan Tahap 1 berikut secara kritis, sinis ke iklan lebay, tapi tetap adil:\n${JSON.stringify(auditorPayload)}${preferenceSuffix}`,
            },
          ],
        },
      ],
      config: {
        systemInstruction: PASS2_AUDITOR_INSTRUCTION,
        temperature: 0.35,
        responseMimeType: "application/json",
        thinkingConfig: { thinkingBudget: 512 },
      },
    });
    const pass2Ms = Date.now() - tPass2;
    const rawAuditText = res2.text;
    if (!rawAuditText) {
      throw new Error("Empty Pass 2 response");
    }

    const parsedAudit = extractJsonObject(rawAuditText) as AuditPassPayload;

    let normalizedRec: PersonalRecommendation | undefined;
    if (hasPersonalPref && parsedAudit.recommendation) {
      const recCheck = PersonalRecommendationSchema.safeParse(
        parsedAudit.recommendation
      );
      if (recCheck.success) {
        normalizedRec = normalizeRecommendation(
          recCheck.data,
          pass1Dataset.items,
          req.maxBudget
        );
      }
    }

    const merged = mergeAuditIntoDataset(pass1Dataset, {
      ...parsedAudit,
      recommendation: normalizedRec,
    });
    const pass2Tokens = res2.usageMetadata?.totalTokenCount ?? 0;

    const finalDataset = ComparisonDatasetSchema.parse({
      ...merged,
      telemetry: {
        searchQueryCount: searchQueries.length,
        groundedItemCount,
        totalTokens: (pass1Tokens ?? 0) + pass2Tokens,
      },
    });

    return {
      dataset: finalDataset,
      source: "gemini",
      grounded: isGrounded,
      model: modelLabel,
      pass1Ms,
      pass2Ms,
    };
  } catch (auditErr) {
    console.warn(
      "[CekDulu] Pass 2 auditor failed, returning calibrated Pass 1 dataset:",
      auditErr
    );
    const pass2Ms = Date.now() - tPass2;
    const fallbackHeadline =
      pass1Dataset.items.length >= 2
        ? `${pass1Dataset.items[0].name} vs ${pass1Dataset.items[1].name}: cek hitungan real-nya di bawah`
        : pass1Dataset.tag;
    return {
      dataset: {
        ...pass1Dataset,
        headline: fallbackHeadline,
      },
      source: "gemini",
      grounded: isGrounded,
      model: modelLabel,
      pass1Ms,
      pass2Ms,
    };
  }
}

const ADD_CONTENDER_SYSTEM_INSTRUCTION = `Kamu adalah "Otti", berang-berang kecil anti-ketipu iklan yang lincah, kritis pada klaim lebay & biaya tersembunyi, tapi akrab sama user ("kamu").

TUGAS:
User mau MENAMBAHKAN 1 PENANTANG BARU ke perbandingan produk yang sudah ada.
WAJIB gunakan Google Search (dan urlContext jika ada URL terbuka) untuk mengecek harga pasaran Indonesia terbaru, varian standar, biaya asli (costData), keluhan 3â€“6 bulan (longTermIssues), dan klaim iklan vs realita HANYA untuk 1 produk baru tersebut.
Pastikan skor (balanced, hemat, nyaman, awet) dan coords (x, y) selaras relatif terhadap kandidat yang sudah ada, dan field "rows" WAJIB memakai persis key dari rowLabels yang diberikan!

FORMAT OUTPUT:
Tulis dulu 1 kalimat ringkasan fakta (sebut NAMA PRODUK, varian, harga pasaran Indonesia, dan 1 temuan penting dari pencarian web), lalu langsung diikuti blok \`\`\`json ... \`\`\` yang valid berisi SATU objek ProductItem:
{
  "id": "slug-produk-baru",
  "name": "Nama Produk Baru",
  "variantAssumed": "Varian patokan",
  "swatch": "#DDEBE4",
  "tagPrice": "Rp ...",
  "realPrice": "Hitungan biaya asli singkat",
  "costData": { "tagPriceIdr": 0, "netQty": 0, "unit": "", "refillPriceIdr": 0, "monthlyExtraIdr": 0 },
  "scores": { "balanced": 85, "hemat": 80, "nyaman": 86, "awet": 84 },
  "coords": { "x": 60, "y": 30 },
  "vibeLine": "1 kalimat honest summary (maks 22 kata)",
  "good": ["Kelebihan nyata 1", "Kelebihan nyata 2"],
  "minus": "1 kalimat minus utama",
  "longTermIssues": "1 kalimat keluhan pemakaian 3â€“6 bulan / garansi di Indonesia",
  "claim": "Klaim: \\"...\\"",
  "reality": "Realita pemakaian sehari-hari",
  "rows": { "<setiap key dari rowLabels>": "Isi singkat" }
}
Hapus field di dalam costData yang tidak relevan/bernilai 0 (jangan kirim netQty: 0).`;

export async function generateSingleContenderWithGemini(params: {
  dataset: ComparisonDataset;
  candidate: string;
  openUrl?: string;
}): Promise<{
  dataset: ComparisonDataset;
  addedItemId: string;
  source: "gemini" | "demo-fallback";
  grounded: boolean;
  model: string;
}> {
  const { dataset, candidate, openUrl } = params;
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
  const useSearch = process.env.ENABLE_SEARCH_GROUNDING === "true";
  const { client: ai, backend } = createGenAIClient();
  const nextSwatch = SWATCH_PALETTE[dataset.items.length % SWATCH_PALETTE.length];

  if (!ai) {
    const demoRows: Record<string, string> = {};
    for (const r of dataset.rowLabels) {
      demoRows[r.key] = "Pratinjau lokal â€” aktifkan Vertex AI untuk data live";
    }
    const demoItem: ProductItem = {
      id: `demo-add-${dataset.items.length + 1}`,
      name: candidate,
      variantAssumed: "Varian standar",
      swatch: nextSwatch,
      tagPrice: "Mid-range",
      realPrice: "Mode demo lokal",
      scores: { balanced: 84, hemat: 82, nyaman: 85, awet: 83 },
      coords: { x: 60, y: 32 },
      vibeLine: `Pratinjau penantang baru "${candidate}" siap diadu setelah AI aktif.`,
      good: ["Data live akan muncul otomatis saat Vertex AI aktif"],
      minus: "Mode demo lokal: harga & minus asli belum ditarik dari web.",
      claim: `Klaim populer tentang ${candidate}`,
      reality: "Realita pemakaian akan dibongkar otomatis dari review asli.",
      rows: demoRows,
    };
    const merged = mergeContenderIntoDataset({
      dataset,
      newItem: demoItem,
      newSources: [],
      newSupports: [],
      rawChunkIndexToNewSourceIndex: new Map(),
      swatch: nextSwatch,
    });
    return {
      ...merged,
      source: "demo-fallback",
      grounded: false,
      model: "local-demo",
    };
  }

  const existingSummary = dataset.items.map((it) => ({
    name: it.name,
    variantAssumed: it.variantAssumed,
    tagPrice: it.tagPrice,
    realPrice: it.realPrice,
    scores: it.scores,
  }));

  const prompt = [
    `KATEGORI: ${dataset.tag} (${dataset.category ?? "other"})`,
    `JUDUL PERBANDINGAN: ${dataset.headline}`,
    `ROW LABELS WAJIB (isi semua key ini di field "rows"): ${JSON.stringify(dataset.rowLabels)}`,
    `KANDIDAT YANG SUDAH ADA: ${JSON.stringify(existingSummary)}`,
    "",
    `PENANTANG BARU YANG HARUS DIBEDAH: ${candidate}`,
    ...(openUrl
      ? [`URL TERBUKA PENANTANG BARU (baca langsung via urlContext): ${openUrl}`]
      : []),
  ].join("\n");

  const tools: Array<Record<string, unknown>> = [];
  if (openUrl) tools.push({ urlContext: {} });
  if (useSearch) tools.push({ googleSearch: {} });

  const response = await ai.models.generateContent({
    model,
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    config: {
      systemInstruction: ADD_CONTENDER_SYSTEM_INSTRUCTION,
      temperature: 0.35,
      thinkingConfig: { thinkingBudget: 0 },
      ...(tools.length > 0 ? { tools } : { responseMimeType: "application/json" }),
    },
  });

  const text = response.text;
  if (!text) {
    throw new Error("Empty response when adding contender");
  }

  const parsed = extractJsonObject(text) as Record<string, unknown>;
  // Sanitize zero values in costData if model emitted 0 for netQty/usageMonths
  if (parsed && typeof parsed === "object" && parsed.costData && typeof parsed.costData === "object") {
    const cd = parsed.costData as Record<string, unknown>;
    if (typeof cd.netQty === "number" && cd.netQty <= 0) delete cd.netQty;
    if (typeof cd.usageMonths === "number" && cd.usageMonths <= 0) delete cd.usageMonths;
  }

  const validatedItem = ProductItemSchema.parse(parsed);
  const {
    sources,
    searchQueries,
    supports,
    rawChunkIndexToSourceIndex,
  } = extractGroundingEvidence(response);

  const merged = mergeContenderIntoDataset({
    dataset,
    newItem: validatedItem,
    newSources: sources,
    newSupports: supports,
    rawChunkIndexToNewSourceIndex: rawChunkIndexToSourceIndex,
    newSearchQueries: searchQueries,
    swatch: nextSwatch,
  });

  return {
    ...merged,
    source: "gemini",
    grounded: useSearch && sources.length > 0,
    model: `${backend}:${model}`,
  };
}

const FOLLOWUP_SYSTEM_INSTRUCTION = `Kamu adalah "Otti", berang-berang kecil anti-ketipu iklan yang lincah, ceplas-ceplos, jujur, dan akrab sama user ("kamu").
TUGAS: Jawab pertanyaan lanjutan user HANYA berdasarkan data perbandingan produk yang sudah ada di bawah ini (jangan mengarang angka/fakta baru di luar data; kalau ada detail yang tidak ada di data, bilang jujur singkat).
Gaya bahasa: santai, lugas, maksimal 3â€“4 kalimat padat, tanpa istilah kaku ("Real Cost", "komprehensif").

Kembalikan HANYA valid JSON dengan format persis:
{
  "answer": "Jawaban singkat, to-the-point ala Otti (maks 4 kalimat)",
  "suggestedPickId": "id produk yang paling cocok untuk pertanyaan ini (HARUS persis dari items[].id) atau null jika tidak mengarah ke 1 pemenang"
}`;

export async function generateFollowUpAnswerWithGemini(params: {
  dataset: ComparisonDataset;
  question: string;
  history?: FollowUpTurn[];
}): Promise<{
  answer: string;
  suggestedPickId: string | null;
  source: "gemini" | "demo-fallback";
  model: string;
}> {
  const { dataset, question, history = [] } = params;
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
  const { client: ai, backend } = createGenAIClient();

  if (!ai) {
    const top = dataset.items[0];
    return {
      answer: `Mode demo lokal aktif â€” untuk "${question}", secara umum ${top?.name ?? "opsi #1"} paling seimbang dari data yang ada. Aktifkan Vertex AI biar Otti bisa jawab detail pertanyaan kamu.`,
      suggestedPickId: top?.id ?? null,
      source: "demo-fallback",
      model: "local-demo",
    };
  }

  const compactContext = {
    tag: dataset.tag,
    headline: dataset.headline,
    variantWarning: dataset.variantWarning,
    sleeperPick: dataset.sleeperPick,
    items: dataset.items.map((it) => ({
      id: it.id,
      name: it.name,
      variantAssumed: it.variantAssumed,
      tagPrice: it.tagPrice,
      realPrice: it.realPrice,
      scores: it.scores,
      good: it.good,
      minus: it.minus,
      longTermIssues: it.longTermIssues,
      claim: it.claim,
      reality: it.reality,
      rows: it.rows,
    })),
  };

  const historyText =
    history.length > 0
      ? `\nRIWAYAT OBROLAN SEBELUMNYA:\n${history.map((h) => `${h.role === "user" ? "User" : "Otti"}: ${h.text}`).join("\n")}\n`
      : "";

  const prompt = `DATA PERBANDINGAN:\n${JSON.stringify(compactContext, null, 2)}${historyText}\nPERTANYAAN BARU USER:\n${question}`;

  const response = await ai.models.generateContent({
    model,
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    config: {
      systemInstruction: FOLLOWUP_SYSTEM_INSTRUCTION,
      temperature: 0.3,
      thinkingConfig: { thinkingBudget: 0 },
      responseMimeType: "application/json",
    },
  });

  const text = response.text;
  if (!text) {
    throw new Error("Empty follow-up response from Gemini");
  }

  const parsed = extractJsonObject(text) as {
    answer?: unknown;
    suggestedPickId?: unknown;
  };
  const answer =
    typeof parsed.answer === "string" && parsed.answer.trim()
      ? parsed.answer.trim()
      : "Hmm, Otti belum nemu jawaban pastinya dari data ini. Coba tanyakan lebih spesifik ya.";

  const validIds = new Set(dataset.items.map((it) => it.id));
  const rawPick =
    typeof parsed.suggestedPickId === "string" ? parsed.suggestedPickId : null;
  const suggestedPickId = rawPick && validIds.has(rawPick) ? rawPick : null;

  return {
    answer,
    suggestedPickId,
    source: "gemini",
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
      realPrice: "Real cost stabil Â· siap pakai",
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
        "Biasanya ada kompromi di material atau fitur tambahan â€” akan dibongkar otomatis saat live.",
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
    tag: "Mode demo lokal Â· Pencarian Rekomendasi",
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
  const {
    sources,
    searchQueries,
    supports,
    rawChunkIndexToSourceIndex,
    totalTokens,
  } = extractGroundingEvidence(response);

  const swatchItems = validated.items.map((item, idx) => ({
    ...item,
    swatch: SWATCH_PALETTE[idx % SWATCH_PALETTE.length],
  }));
  const costCalibrated = calibrateCostMetrics(swatchItems, validated.category);
  const normalizedItems = mapGroundingSupportsToItems(
    costCalibrated,
    sources,
    supports,
    rawChunkIndexToSourceIndex
  );
  const groundedItemCount = normalizedItems.filter(
    (it) => it.citation?.verified
  ).length;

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
    telemetry: {
      searchQueryCount: searchQueries.length,
      groundedItemCount,
      totalTokens,
    },
    recommendation: normalizedRecommendation,
  };

  return {
    dataset: normalized,
    source: "gemini",
    grounded: useSearch && sources.length > 0,
    model: `${backend}:${model}`,
  };
}
