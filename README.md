<p align="center">
  <img src="public/otti-avatar.jpg" alt="Otti Mascot" width="96" />
</p>

<h1 align="center">Otti — Si Kecil Anti-Ketipu Iklan</h1>

<p align="center">
  An AI-powered product comparator &amp; honest shopping assistant fronted by <strong>Otti</strong>, an Asian Small-Clawed Otter who exposes marketing overclaims, hidden unit costs, and 3–6 month ownership traps — backed by live web sources you can open and check yourself.
</p>

<p align="center">
  <a href="https://otti-app.vercel.app"><strong>Live Demo: otti-app.vercel.app</strong></a>
</p>

---

## Why Otti?

Online shopping decisions (skincare, makeup, mechanical keyboards, laptops, boarding rooms, everyday gear) are flooded with sponsored reviews, misleading marketing claims, and hidden costs (smaller net weight, refill traps, extra monthly fees).

**Otti** helps everyday buyers make calm, rational decisions in seconds through two core workflows:
1. **Bandingin (Compare 2–4 Candidates):** Compare items by **product name / open URL**, **pasted descriptions**, or **uploaded product/cart screenshots** (multimodal vision with append-mode previews).
2. **Cariin Rekomendasi (Discover from Scratch):** Describe what you need, your custom priority, and your max budget — Otti finds **3–4 real products available in Indonesia** and ranks them honestly.

---

## Key Features & Engineering Highlights

- **Two-Pass Agentic Compare + Progressive SSE Streaming (`/api/compare/stream`):**
  - **Pass 1 (Fact Researcher):** Runs **Gemini 3.5 Flash** on **Vertex AI** with **Google Search Grounding** (+ **`urlContext`** for open brand/store URLs) to stream product cards, specs, and prices before the audit finishes.
  - **Pass 2 (Cynical Auditor):** Audits marketing overclaims (`Bongkar`), 3–6 month failure modes, selective **`WILDCARD OTTI`** alternatives, and smart clarifier chips with **0 extra search queries**, hydrating the workspace in place. If the audit fails or misses a product, the UI says so and offers **`Coba audit lagi`** (`/api/compare/audit`), which repeats only this pass. Unfinished audits are never written to the shared cache.
- **One Cost Definition (`src/lib/cost.ts`):** The real cost is the total spend over 12 months of normal use: first purchase, refills, monthly fees, and one-time fees. It is computed in TypeScript and shown under the shop price with its assumptions. When usage time is unknown, products are compared per unit; when the units differ, Otti says the costs cannot be compared yet instead of forcing a score. `hemat` scores and the Sweet Spot 2D Map `x` coordinates come from the same numbers.
- **Budget Checked in Code (`src/lib/budget.ts`):** Reads budgets such as `200rb`, `1,5 jt`, or `Rp 1.500.000` and compares them with the first purchase (or the monthly total for rent). An AI pick that is over budget is replaced, and the UI shows by how much each product exceeds it.
- **Price Proof (`src/lib/evidence.ts`):** A price gets **`Cek harganya di [1]`** only when a source-linked sentence names that exact product and states that price; otherwise it says **`Harga belum terverifikasi`**. Google returns the model's sentences linked to pages, not the page text, so the badge does not mean the page itself was read. Seller pages may support prices and specs, but not Otti's verdict on a claim. Every result shows the date it was checked, including cached ones.
  A price from a page that is two or more months old is marked **`Harga lama, per Sep 2026`**.
- **Correct a Price Yourself (`src/lib/user-price.ts`):** **`Harga di tokoku beda`** takes the user's own price, shipping, service fee, and voucher (or the monthly rent). Costs, ranking, budget status, and map are recomputed in the browser without an AI call, and Otti's price can be restored. These prices are never written to the shared cache or share links; they are sent only when the user asks Otti a question, changes the priority, or saves the PNG.
- **Scores From a Checklist (`src/lib/scoring.ts`):** The AI answers 5–6 fixed questions per category (yes / partly / no / unknown, with a reason) and TypeScript turns the answers into scores. An answer without a reason counts as unknown, and questions about real use only get a full yes from a review or test, not from a spec sheet. Gaps below 5 points are shown as **`Beda tipis`**, and a headline that contradicts the ranking is replaced. **`Kenapa skornya segini?`** lists every answer. Presets keep their hand-written scores.
- **Skincare Safety Check (`src/lib/bpom.ts`):** Product names are compared with one dated BPOM list of problem cosmetics (press release of 13 July 2026), stored in the repository. An exact brand and product match is flagged and cannot win; a similar name only gets "check it yourself". Otti does not query BPOM and never calls a product safe.
- **Bounded AI Calls (`src/lib/ai-call.ts`):** Every Gemini call has a time limit and at most one retry for temporary errors or empty replies. Timeouts return a clear message and refund the quota (refunds are capped).
- **Interactive Follow-Up Loops:**
  - **`+ Tambah penantang` (`/api/compare/add`):** Append up to 4 contenders without re-querying existing items, preserving citation indices and recalibrating TCO.
  - **1-Tap Smart Clarifier Chips (`/api/recommend`):** Refine the personal verdict with zero extra search queries.
  - **Bounded Follow-Up Q&A (`Tanya lanjutan ke Otti`, `/api/compare/ask`):** Up to 3 contextual follow-up turns with WhatsApp-style thinking indicator and typewriter reveal.
- **Inputs-Only Share Links (`/c/[id]`) + Poll:** A shared link carries only the product names (or the search request), priority, and budget that the sender reviews first, never the prices, scores, or audit. Friends vote in **`Kamu tim mana?`** and run their own check with **`Adu versi kamu`**. Links expire after 90 days, are `noindex`, and get a `1200×630` preview image that shows names only.
- **Private PNG Report (`/api/card`):** `Simpan PNG` renders the full result for the person who ran it. Nothing is stored.
- **Keyless Production Security & Billing Protection:**
  - **Vercel OIDC + GCP Workload Identity Federation** (`src/lib/gcp-auth.ts`) — zero static GCP JSON keys.
  - **3-Layer Abuse Guard:** Zero-API-call viral presets, 7-day Firestore comparison cache (`cmp_v6_`), and per-IP + global daily rate limits with VIP Pass support.
- **Privacy-Safe Request Logs (`src/lib/request-log.ts`):** One JSON line per AI request with duration, search queries, tokens, audit status, cache hit, and error type. Never search text, user input, or IP addresses.
- **Mobile-First Pop-Bento UI + Pixel Otti Mascot:**
  - True 2-column Left-vs-Right VS cards/tables on mobile (`390×844`, `0px` horizontal overflow), portaled Bottom Sheet Picker, Sweet Spot 2D Map, and an interactive 48-frame 64×64 pixel-art Otti desktop pet (`OttiPetOverlay.tsx`).

---

## Tech Stack

- **Framework:** Next.js 16 (App Router, Turbopack, Cache Components), React 19, TypeScript 5
- **Styling & UI:** Tailwind CSS v4, Lucide Icons, Cobalt & Ochre Pop-Bento Design System
- **AI & Grounding:** `@google/genai` (Vertex AI & AI Studio), Gemini 3.5 Flash, Google Search Grounding, `urlContext`, Multimodal Vision
- **Validation & Persistence:** Zod v4, Google Cloud Firestore (`@google-cloud/firestore`) with automatic in-memory fallback, Vercel OIDC (`@vercel/oidc`) + `google-auth-library`

---

## Project Structure

```text
src/
├── app/
│   ├── api/
│   │   ├── compare/
│   │   │   ├── stream/route.ts  # Two-Pass SSE streaming compare endpoint
│   │   │   ├── audit/route.ts   # Repeat only the audit pass after a failure
│   │   │   ├── add/route.ts     # Incremental contender addition (up to 4 items)
│   │   │   └── ask/route.ts     # Bounded 3-turn follow-up Q&A
│   │   ├── card/route.tsx       # Render the PNG report (stores nothing)
│   │   ├── discover/route.ts    # Discover 3-4 real products by need & max budget
│   │   ├── recommend/route.ts   # On-demand custom priority & budget re-scoring
│   │   ├── share/route.ts       # Create inputs-only /c/[id] links (90 days)
│   │   ├── share/[id]/vote/route.ts # Read & cast poll votes, one per device
│   │   └── quota/route.ts       # Live quota check & VIP Pass validation
│   ├── c/[id]/
│   │   ├── page.tsx             # Shared inputs, poll & "Adu versi kamu" prefill
│   │   ├── not-found.tsx        # Friendly 404 for unknown share IDs
│   │   ├── opengraph-image.tsx  # Dynamic 1200x630 Pop-Bento OG card
│   │   └── twitter-image.tsx    # Twitter/X card re-export
│   ├── globals.css              # Pop-Bento tokens, tactile shadows, typing animations
│   ├── layout.tsx               # Fonts (Plus Jakarta Sans, JetBrains Mono) & metadata
│   └── page.tsx
├── components/
│   ├── CekDuluApp.tsx           # Main shell, 2-menu nav, SSE consumer, version footer
│   ├── ComparisonWorkspace.tsx  # Verdict, share button, VS matrix, 2D map, Q&A, sources
│   ├── OttiPetOverlay.tsx       # 48-frame pixel-art Otti companion
│   ├── PriceEditForm.tsx        # "Harga di tokoku beda" form
│   ├── SafeBuyPanel.tsx         # "Aman dibeli?" panel for skincare
│   ├── ScoreReasons.tsx         # Checklist behind each score
│   ├── SharePoll.tsx            # "Kamu tim mana?" poll on shared pages
│   └── VipModal.tsx             # Quota Bento tiles & VIP Pass unlock modal
└── lib/
    ├── ai-call.ts               # Time limit & single retry around Gemini calls
    ├── bpom.ts                  # Strict name matching against BPOM's list
    ├── bpom-list.ts             # The list itself, with source and date
    ├── budget.ts                # Budget parsing, budget status & final recommendation
    ├── checked-at.ts            # "Dicek" date label & old-price check
    ├── cost.ts                  # 12-month cost, unit prices, hemat scores & map x
    ├── evidence.ts              # Price proof & independent sources per product
    ├── gcp-auth.ts              # Keyless Vercel OIDC -> GCP WIF auth client
    ├── gemini.ts                # Two-Pass Researcher/Auditor, urlContext, grounding parser
    ├── link-resolver.ts         # Redirect & slug extractor + open URL & shortlink guard
    ├── presets.ts               # Curated zero-API-call demo datasets
    ├── request-log.ts           # One structured log line per AI request
    ├── rupiah.ts                # Rupiah formatting & amount parsing
    ├── schema.ts                # Zod v4 schemas
    ├── scoring.ts               # Checklists, scores, ties & headline check
    ├── share-card.ts            # Share limits, cleaning, legacy links, prefill hash
    ├── source-match.ts          # Decides whether a source names the exact product
    ├── storage.ts               # Firestore + in-memory cache, shares, votes, rate limits
    ├── tco.ts                   # Item clean-up, audit merge & contender merge
    ├── user-price.ts            # Recompute everything with the user's own prices
    ├── version.ts               # Single-source APP_VERSION synced with package.json
    ├── ip.ts                    # Client IP extraction helper
    └── *.test.ts                # Node unit tests (`npm test`)
evals/                           # 15 comparison cases against real prices (paid, run by hand)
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

3. **Run tests & development server:**
   ```bash
   npm test
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

GitHub Actions runs lint, tests, and the build on every push and pull request without calling the AI. To measure answer quality before changing a prompt or model, see [evals/README.md](./evals/README.md); those runs use paid Gemini calls.

---

## License

This project is licensed under the **MIT License** — see [LICENSE](./LICENSE) for details.

Copyright (c) 2026 David Putra Herlambang
