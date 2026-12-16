# CekDulu — Honest Product Comparator

Web app pembanding 2–4 produk harian (makeup, skincare, gadget, laptop, hingga kamar kos) untuk melihat **real cost**, **overclaim vs realita pemakaian**, dan **pilihan paling worth it** sesuai prioritas pengguna.

## Arsitektur & Fitur Utama
- **Frontend-Heavy Client Engine (0 ms, 0 API call):** Re-ranking prioritas (*Balance, Budget friendly, Daily, Long-term*), toggle *Real cost vs Harga etalase*, *Side-by-side diff*, dan *Sweet Spot 2D Map* berjalan 100% di sisi klien.
- **3 Mode Input:** Nama/Link (2–4 item), Paste deskripsi/brosur, dan Upload Screenshot (multimodal Vision via `@google/genai`).
- **Proteksi Billing 3 Lapis:**
  1. **Preset demo gratis (0 API call)** untuk Beauty, Tech, dan Living.
  2. **Cache 7 hari** di Cloud Firestore (fallback otomatis ke memory store saat dev lokal).
  3. **Per-IP Limit (2×/hari) + Global Daily Cap (30×/hari)** + **VIP / Recruiter Pass** (`BESTIE`, `HR2026`, `RECRUITER`).

## Menjalankan Secara Lokal

1. Salin template environment:
   ```bash
   cp .env.example .env.local
   ```
2. *(Opsional)* Isi `GEMINI_API_KEY` di `.env.local` agar mode custom memakai Gemini Live. Jika masih kosong, aplikasi tetap berjalan lancar menggunakan demo fallback lokal + 3 preset bawaan.
3. Jalankan dev server:
   ```bash
   npm run dev
   ```
4. Buka `http://localhost:3000`.

## Deploy ke Vercel
1. Push repository ini ke GitHub.
2. Import di Vercel, lalu tambahkan environment variables dari `.env.example` (`GEMINI_API_KEY`, `VIP_CODES`, `DAILY_IP_LIMIT`, `DAILY_GLOBAL_LIMIT`, serta opsional `GCP_PROJECT_ID`, `GCP_CLIENT_EMAIL`, `GCP_PRIVATE_KEY` untuk Firestore).
