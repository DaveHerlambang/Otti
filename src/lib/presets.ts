import type { ComparisonDataset } from "./schema";

export type PresetKey = "cushion" | "laptop" | "kos";

export interface PresetMeta {
  key: PresetKey;
  badge: string;
  badgeBg: string;
  cardBg: string;
  countLabel: string;
  title: string;
  subtitle: string;
}

export const PRESET_CARDS: PresetMeta[] = [
  {
    key: "cushion",
    badge: "BEAUTY",
    badgeBg: "#9F3A4C",
    cardBg: "#FBF3F4",
    countLabel: "3 items",
    title: "Cushion viral 100–180rb",
    subtitle: "Somethinc vs Skintific vs Wardah",
  },
  {
    key: "laptop",
    badge: "TECH",
    badgeBg: "#1E40AF",
    cardBg: "#F0F5FC",
    countLabel: "3 items",
    title: "Laptop kerja 10–13jt",
    subtitle: "ThinkBook vs Zenbook vs Swift Go",
  },
  {
    key: "kos",
    badge: "LIVING",
    badgeBg: "#0F766E",
    cardBg: "#EFF7F3",
    countLabel: "3 opsi",
    title: "Kos Jaksel 2 jutaan",
    subtitle: "Tebet vs Pancoran vs Pasming",
  },
];

export const PRESET_DATASETS: Record<PresetKey, ComparisonDataset> = {
  cushion: {
    tag: "Beauty · Cushion viral TikTok",
    category: "skincare",
    headline: "3 Cushion Viral: Mana yang beneran worth the hype?",
    slots: [
      "Somethinc Copy Paste Cushion",
      "Skintific Cover All Cushion",
      "Wardah Colorfit Perfect Glow",
    ],
    rowLabels: [
      { key: "finish", label: "Skin finish" },
      { key: "isi", label: "Netto & price per gram" },
      { key: "awet", label: "Longevity seharian" },
      { key: "cocok", label: "Best for skin type" },
      { key: "spf", label: "SPF protection" },
    ],
    items: [
      {
        id: "sm",
        name: "Somethinc Copy Paste",
        swatch: "#DCE7F5",
        tagPrice: "Rp 185.000 (15 g)",
        costData: { tagPriceIdr: 185000, netQty: 15, unit: "g", refillPriceIdr: 129000 },
        realPrice: "Rp 12.300 / gram · Refill Rp 129rb",
        scores: { balanced: 91, hemat: 78, nyaman: 96, awet: 82 },
        coords: { x: 64, y: 24 },
        vibeLine:
          "Lowkey paling aman buat daily ngantor atau ngampus — ringan banget, gak berasa dempul.",
        good: [
          "Shade range-nya luas, gampang nemu undertone yang nyatu sama kulit",
          "Buat touch up siang tetep seamless, gak gampang patchy",
        ],
        minus:
          "Kalau kulit kamu super oily, area T-zone tetep wajib di-set loose powder setelah 4 jam ya.",
        claim: 'Klaim: "Breathable & tahan seharian"',
        reality:
          "Ringannya beneran approve, tapi kalau kena panas outdoor minyak di hidung tetep muncul sekitar jam ke-4.",
        rows: {
          finish: "Satin natural, your skin but better",
          isi: "15 g (±Rp 12.300/gram)",
          awet: "7–8 jam indoor AC",
          cocok: "Normal, dry, combination",
          spf: "SPF 33 PA++ (tetep layer sunscreen)",
        },
      },
      {
        id: "sk",
        name: "Skintific Cover All",
        swatch: "#F3DCE0",
        tagPrice: "Rp 169.000 (11 g)",
        costData: { tagPriceIdr: 169000, netQty: 11, unit: "g" },
        realPrice: "Rp 15.300 / gram · Netto lebih dikit!",
        scores: { balanced: 85, hemat: 64, nyaman: 78, awet: 95 },
        coords: { x: 40, y: 26 },
        vibeLine:
          "Andalan kalau mau full coverage buat nutup PIE/bekas jerawat dan tahan buat acara sampai malam.",
        good: [
          "Satu tap langsung nge-blur pori dan nutup bekas jerawat",
          "Transferproof-nya mantap, aman gak nempel di layar HP",
        ],
        minus:
          "Isinya cuma 11 gram (jadi lebih cepet habis!), dan bisa kerasa agak dry di kulit dehidrasi.",
        claim: 'Klaim: "169rb udah dapet 12H flawless"',
        reality:
          "Awetnya emang no debat, tapi karena isinya cuma 11g, hitungannya per gram malah paling pricey di list ini.",
        rows: {
          finish: "Velvet matte, high coverage",
          isi: "11 g (±Rp 15.300/gram)",
          awet: "10–12 jam, minim geser",
          cocok: "Oily & acne-prone butuh coverage",
          spf: "SPF 35 PA++++ (tetep layer sunscreen)",
        },
      },
      {
        id: "wd",
        name: "Wardah Colorfit Glow",
        swatch: "#F3E4B8",
        tagPrice: "Rp 125.000 (15 g)",
        costData: { tagPriceIdr: 125000, netQty: 15, unit: "g" },
        realPrice: "Rp 8.300 / gram · Most budget friendly",
        scores: { balanced: 83, hemat: 96, nyaman: 84, awet: 74 },
        coords: { x: 84, y: 40 },
        vibeLine:
          "Budget pick paling aman buat daily look santai, gampang dicari offline maupun keranjang kuning.",
        good: [
          "Netto full 15 gram dengan harga paling ramah dompet",
          "Hasilnya healthy glow natural buat no-makeup makeup look",
        ],
        minus:
          "Ada sedikit oksidasi setengah tingkat setelah 2 jam, aman ambil 1 shade lebih terang.",
        claim: 'Klaim: "No oxidation & healthy glow"',
        reality:
          "Glow-nya cakep buat harga segini, cuma di kulit oily tetep sedikit turun tone-nya setelah 2–3 jam.",
        rows: {
          finish: "Healthy glow ringan",
          isi: "15 g (±Rp 8.300/gram)",
          awet: "5–6 jam, perlu touch up dikit",
          cocok: "Normal to dry buat daily ringan",
          spf: "SPF 33 PA++ (tetep layer sunscreen)",
        },
      },
    ],
  },

  laptop: {
    tag: "Tech · Laptop kerja 10–13jt",
    category: "gadget",
    headline: "3 Laptop Kerja: Mana yang paling worth buat daily hustle?",
    slots: [
      "Lenovo ThinkBook 14 G6",
      "ASUS Zenbook 14 OLED",
      "Acer Swift Go 14",
    ],
    rowLabels: [
      { key: "bat", label: "Real-world battery" },
      { key: "ram", label: "Upgradeable RAM?" },
      { key: "layar", label: "Screen quality" },
      { key: "bobot", label: "Portability (bobot)" },
      { key: "port", label: "Ports & colokan" },
    ],
    items: [
      {
        id: "tb",
        name: "ThinkBook 14 G6",
        swatch: "#DCE7F5",
        tagPrice: "Rp 9.800.000",
        costData: { tagPriceIdr: 9800000 },
        realPrice: "Rp 9,8 jt · Future-proof 4–5 tahun",
        scores: { balanced: 90, hemat: 95, nyaman: 82, awet: 96 },
        coords: { x: 80, y: 26 },
        vibeLine:
          "Pilihan paling rasional kalau mau laptop kerja yang awet dan masih bisa upgrade RAM sendiri.",
        good: [
          "Ada 2 slot RAM! Jadi 2 tahun lagi lemot tinggal upgrade, gak perlu beli baru",
          "Keyboard nyaman banget buat ngetik lama dan port lengkap no ribet dongle",
        ],
        minus:
          "Layarnya masih 45% NTSC — buat ngedit warna desain/konten warnanya agak kurang punchy.",
        claim: 'Klaim: "Up to 11 hours battery life"',
        reality:
          "Real talk buat Chrome 20 tab + Zoom paling tahan 6,5 jam. Masih aman kok buat WFC setengah hari.",
        rows: {
          bat: "±6,5 jam kerja aktif",
          ram: "Yes! Masih ada slot RAM",
          layar: "IPS standar (45% NTSC)",
          bobot: "1,38 kg (masih oke)",
          port: "Full: USB-C, USB-A, HDMI, LAN",
        },
      },
      {
        id: "zb",
        name: "Zenbook 14 OLED",
        swatch: "#F3E4B8",
        tagPrice: "Rp 12.900.000",
        costData: { tagPriceIdr: 12900000 },
        realPrice: "Rp 12,9 jt · RAM disolder permanen",
        scores: { balanced: 88, hemat: 62, nyaman: 96, awet: 72 },
        coords: { x: 34, y: 20 },
        vibeLine:
          "Dream laptop anak WFC — super ringan, layar OLED jernih, dan baterai beneran awet.",
        good: [
          "Layar OLED 100% DCI-P3 cakep banget buat Figma, nonton, & kerja lama",
          "Cuma 1,2 kg + baterai tembus 9 jam lebih, gak wajib bawa charger",
        ],
        minus:
          "RAM 16 GB udah disolder permanen, jadi gak bisa ditambah lagi sampai kapan pun.",
        claim: 'Klaim: "All-day 15 hours battery"',
        reality:
          "Dipakai kerja beneran tahan ~9 jam — udah irit banget sih, tapi ya tetep gak sampai 15 jam.",
        rows: {
          bat: "±9,5 jam kerja aktif",
          ram: "No (disolder permanen)",
          layar: "OLED tajam (100% DCI-P3)",
          bobot: "1,22 kg (paling ringan)",
          port: "USB-C ×2, USB-A, HDMI",
        },
      },
      {
        id: "sg",
        name: "Swift Go 14",
        swatch: "#DDEBE4",
        tagPrice: "Rp 11.200.000",
        costData: { tagPriceIdr: 11200000 },
        realPrice: "Rp 11,2 jt · Kenceng tapi RAM fix",
        scores: { balanced: 85, hemat: 78, nyaman: 84, awet: 78 },
        coords: { x: 60, y: 38 },
        vibeLine:
          "Sweet spot kalau butuh speed buat multitasking berat tapi tetep mau bodi slim.",
        good: [
          "Performa chipset paling ngebut di range 11jt buat data & edit video ringan",
          "Layar 100% sRGB udah aman banget buat bikin konten",
        ],
        minus:
          "Fan noise lumayan kedengeran pas lagi render/kerja berat, dan RAM gak bisa di-upgrade.",
        claim: 'Klaim: "Thin, fast, whisper-quiet"',
        reality:
          "Kencengnya beneran berasa, tapi kalau buka app berat kipasnya cukup kedengeran di tempat sepi.",
        rows: {
          bat: "±7,5 jam kerja aktif",
          ram: "No (disolder permanen)",
          layar: "IPS crisp (100% sRGB)",
          bobot: "1,25 kg (ringan)",
          port: "USB-C ×2, USB-A, HDMI, MicroSD",
        },
      },
    ],
  },

  kos: {
    tag: "Living · Survei kos Jaksel",
    category: "kos",
    headline: "3 Kos Jaksel: Mana yang beneran ramah di gaji bulanan?",
    slots: [
      "Kos Cemara Pancoran",
      "Kos Melati Tebet",
      "Kos Rindang Pasar Minggu",
    ],
    rowLabels: [
      { key: "total", label: "Real monthly spend" },
      { key: "jarak", label: "Commute & akses" },
      { key: "kamar", label: "Room vibe & size" },
      { key: "listrik", label: "Listrik & parkir" },
    ],
    items: [
      {
        id: "cm",
        name: "Kos Cemara · Pancoran",
        swatch: "#DDEBE4",
        tagPrice: "Rp 2.100.000 / bln",
        costData: { tagPriceIdr: 2100000, unit: "bulan" },
        realPrice: "Rp 2.100.000 / bln (all-in, no hidden fee)",
        scores: { balanced: 92, hemat: 88, nyaman: 90, awet: 92 },
        coords: { x: 74, y: 22 },
        vibeLine:
          "Peace of mind banget karena udah all-in — gak ada tagihan kaget pas akhir bulan.",
        good: [
          "Listrik AC, WiFi kenceng, sama parkir motor udah include",
          "Jendela besar, sirkulasi oke, gak bikin kamar pengap",
        ],
        minus:
          "Ke stasiun KRL agak tanggung kalau jalan kaki, perlu naik ojol sekitar 10 menit.",
        claim: 'Iklan: "2,1 juta bersih terima beres"',
        reality:
          "Beneran no hidden fee, gak ada biaya tambahan aneh-aneh di luar sewa.",
        rows: {
          total: "Rp 2,10 jt (fix tiap bulan)",
          jarak: "10 menit ke Kuningan / stasiun",
          kamar: "3 × 3,5 m · bright & comfy",
          listrik: "All-in masuk harga sewa",
        },
      },
      {
        id: "ml",
        name: "Kos Melati · Tebet",
        swatch: "#F3DCE0",
        tagPrice: "Rp 1.850.000 / bln",
        costData: { tagPriceIdr: 1850000, unit: "bulan", monthlyExtraIdr: 480000 },
        realPrice: "±Rp 2.330.000 / bln (+480rb hidden cost!)",
        scores: { balanced: 80, hemat: 68, nyaman: 86, awet: 76 },
        coords: { x: 42, y: 38 },
        vibeLine:
          "Menang telak di lokasi deket KRL & kuliner Tebet, tapi real cost-nya ternyata paling tinggi.",
        good: [
          "Cuma 7 menit jalan kaki ke Stasiun Tebet, hemat ongkos commute",
          "Surganya cari makan malam & coffee shop",
        ],
        minus:
          "Harga 1,85 jt belum termasuk token AC (~330rb), parkir motor (100rb), & iuran sampah (50rb).",
        claim: 'Iklan: "Steal deal cuma 1,85 juta!"',
        reality:
          "Begitu ditotal sama token listrik dan parkir, real spend-nya tembus ~Rp 2,33 juta/bulan.",
        rows: {
          total: "±Rp 2,33 jt include token & parkir",
          jarak: "7 menit jalan ke Stasiun Tebet",
          kamar: "3 × 3 m · agak tight buat meja WFH",
          listrik: "Token sendiri + parkir bayar terpisah",
        },
      },
      {
        id: "rd",
        name: "Kos Rindang · Pasar Minggu",
        swatch: "#DCE7F5",
        tagPrice: "Rp 1.650.000 / bln",
        costData: { tagPriceIdr: 1650000, unit: "bulan", monthlyExtraIdr: 330000 },
        realPrice: "±Rp 1.980.000 / bln (+ token)",
        scores: { balanced: 87, hemat: 95, nyaman: 92, awet: 88 },
        coords: { x: 86, y: 30 },
        vibeLine:
          "Hidden gem buat anak WFH — kamar paling luas dan total bulanannya tetep paling hemat.",
        good: [
          "Kamar lega 3,5 × 4 m, muat desk setup besar tanpa sumpek",
          "Vibe tenang & adem, enak banget buat istirahat",
        ],
        minus:
          "Akses gang khusus motor, dan kalau WFO ke SCBD siap-siap ±40 menit pas rush hour.",
        claim: 'Iklan: "1,65 juta kamar spacious"',
        reality:
          "Kamarnya emang beneran luas, cuma siapin ekstra ~Rp 330rb/bulan buat token AC & kebersihan.",
        rows: {
          total: "±Rp 1,98 jt include estimasi token",
          jarak: "12 menit ke Stasiun Pasar Minggu",
          kamar: "3,5 × 4 m · paling spacious & quiet",
          listrik: "Token sendiri (~280rb) + iuran 50rb",
        },
      },
    ],
  },
};
