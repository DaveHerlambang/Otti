<p align="center">
  <img src="public/otti-avatar.jpg" alt="Otti Mascot" width="96" />
</p>

<h1 align="center">Otti — Si Kecil Anti-Ketipu Iklan</h1>

<p align="center">
  An AI-powered product comparator &amp; honest shopping assistant fronted by <strong>Otti</strong>, an Asian Small-Clawed Otter who exposes marketing overclaims, hidden costs, and hype — backed by verified live web sources.
</p>

---

## Why Otti?

Online shopping decisions (skincare, makeup, mechanical keyboards, laptops, boarding rooms, everyday gear) are flooded with sponsored reviews, misleading marketing claims, and hidden costs (smaller net weight, refill traps, extra monthly fees).

**Otti** helps everyday buyers make calm, rational decisions in seconds through two core workflows:
1. **Bandingin (Compare 2–4 Candidates):** Compare items by **product name / readable URL**, **pasted descriptions**, or **uploaded product screenshots** (multimodal vision).
2. **Cariin Rekomendasi (Discover from Scratch):** Don't know which product to buy yet? Describe what you need, your custom priority, and your max budget — Otti searches for **3–4 real products available in Indonesia** and ranks them honestly.

---

## Key Features & Engineering Highlights

- **Verified Live Evidence (Zero Invented URLs):** Powered by **Gemini 3.5 Flash** on **Vertex AI** (or Google AI Studio) with live **Google Search Grounding**. Citation URLs and search queries are extracted strictly server-side from `groundingMetadata.groundingChunks` — never trusted from free-form LLM output.
- **Latency & Grounding Optimization:** Uses a grounded brief + fenced JSON output contract with `thinkingConfig: { thinkingBudget: 0 }`, reducing response latency from ~38s down to ~8–15s while reliably preserving verified web citations.
- **Custom Priority & Max Budget Engine:**
  - Optional priority & budget fields in the initial composer (processed inside the same API call at zero extra quota).
  - On-demand **`+ Custom & budget`** verdict drawer on the results page powered by a lightweight `/api/recommend` endpoint (no redundant web search), displaying per-item **`Masuk budget` / `Mepet budget` / `Over budget`** badges and honest **Anti-FOMO warnings** when no option fits.
- **Anti-Hallucination Link Resolver (`src/lib/link-resolver.ts`):** Follows standard HTTP redirects server-side to extract product names from readable marketplace URLs (desktop Shopee, Tokopedia, Blibli, Sociolla, open brand pages) and gracefully rejects opaque login-gated shortlinks (`id.shp.ee`, `vt.tiktok.com`) with HTTP `422` **before** consuming quota or calling the model.
- **0 ms Client-Side Re-Ranking Engine:** Switching priority presets (*Balance aja, Budget friendly, Enak buat daily, Long-term / awet*), toggling *Biaya aslinya vs Harga pajangan*, filtering *Show bedanya aja*, and exploring the *Sweet Spot 2D Map* run deterministically in the browser with zero latency and zero extra API calls.
- **Mobile-First Pop-Bento UI (Cobalt, Warm Paper & Ochre):**
  - True **left-vs-right 2-column VS comparison** on mobile (`Cards` & `Tabel`) with zero horizontal scrolling.
  - Custom viewport-anchored **Pop-Bento Bottom Sheet Picker** (`createPortal`) for swapping contenders when comparing 3–4 items.
  - Compact numbered pins (`#1`, `#2`, `#3`) + interactive legend pills on mobile for the *Sweet Spot 2D Map*.
- **3-Layer Billing & Abuse Protection:**
  1. **Zero-API-Call Viral Presets** (Beauty, Tech, Living) for instant free exploration.
  2. **7-Day Deterministic Caching** via Cloud Firestore (with automatic local in-memory fallback).
  3. **Per-IP & Global Daily Rate Limits** (`DAILY_IP_LIMIT`, `DAILY_GLOBAL_LIMIT`, plus separate lightweight `/api/recommend` caps) and a **VIP / Recruiter Pass** modal.

---

## Tech Stack

- **Framework:** Next.js 16 (App Router + Turbopack), React 19, TypeScript 5
- **Styling & UI:** Tailwind CSS v4, Lucide Icons, Custom Cobalt & Ochre Pop-Bento Design System
- **AI & Grounding:** `@google/genai` (Vertex AI & AI Studio support), Gemini 3.5 Flash, Google Search Grounding, Multimodal Vision
- **Validation & Persistence:** Zod v4, Google Cloud Firestore (`@google-cloud/firestore`) with memory fallback

---

## Project Structure

```text
src/
├── app/
│   ├── api/
│   │   ├── compare/route.ts     # Compare 2-4 items + link resolution + cache + quota
│   │   ├── discover/route.ts    # Discover 3-4 real products by need & max budget
│   │   ├── recommend/route.ts   # Fast on-demand custom priority & budget re-scoring
│   │   └── quota/route.ts       # Live quota check & VIP / Recruiter Pass validation
│   ├── globals.css              # Pop-Bento tokens, tactile shadows, mobile utilities
│   ├── layout.tsx               # Fonts (Plus Jakarta Sans, JetBrains Mono) & metadata
│   └── page.tsx
├── components/
│   ├── CekDuluApp.tsx           # Main shell: 2-menu navigation, composers, Otti loader
│   ├── ComparisonWorkspace.tsx  # Verdict card, mobile VS matrix, bottom sheet, 2D map, sources
│   └── VipModal.tsx             # Quota Bento tiles & VIP Pass unlock modal
└── lib/
    ├── gemini.ts                # Otti persona prompts, Vertex/AI Studio client, grounding parser
    ├── link-resolver.ts         # Redirect & slug extractor + opaque shortlink guard
    ├── presets.ts               # Curated zero-API-call demo datasets
    ├── schema.ts                # Zod v4 request/response & dataset schemas
    ├── storage.ts               # Firestore + in-memory cache & rate-limit counters
    └── ip.ts                    # Client IP extraction helper
```

---

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   ```bash
   cp .env.example .env.local
   ```
   - **Option A — Vertex AI (recommended for GCP credits / ADC):**
     Set `USE_VERTEX_AI=true`, `GCP_PROJECT_ID=<your-project-id>`, `GCP_LOCATION=global`, `GEMINI_MODEL=gemini-3.5-flash`, and authenticate locally with:
     ```bash
     gcloud auth application-default login
     gcloud auth application-default set-quota-project <your-project-id>
     ```
   - **Option B — Google AI Studio:**
     Set `USE_VERTEX_AI=false` and fill in `GEMINI_API_KEY`.
   - *(No API key yet? The app still runs smoothly with 3 curated presets and a local demo fallback.)*

3. **Run the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

---

## Deploying to Vercel

1. Push this repository to GitHub and import it into Vercel.
2. Add the environment variables from `.env.example` (`GEMINI_MODEL`, `ENABLE_SEARCH_GROUNDING`, `DAILY_IP_LIMIT`, `DAILY_GLOBAL_LIMIT`, `VIP_CODES`, plus your Vertex AI / WIF or AI Studio credentials and optional Firestore config).
3. Deploy — Next.js App Router API routes and static pages build automatically with `npm run build`.
