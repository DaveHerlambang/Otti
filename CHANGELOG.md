# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.4.1] - 2026-12-25

### Changed
- Checklist answers need real evidence. Questions about real use only get a full "Ya" from a review or test, and some questions need a concrete fact, such as the warranty period or the percentage of an active ingredient. Weaker answers count as "Sebagian", with the reason shown (`src/lib/scoring.ts`).
- Comparisons cached by earlier versions are no longer reused, because their checklists were less strict.
- Fluid Compute is enabled in `vercel.json`, so AI requests can run for up to 120 seconds without a dashboard setting.

### Fixed
- Subscriptions and bottled water are no longer rated with the checklist for physical goods.
- Otti's speech bubble no longer runs off the edge of the screen.

## [1.4.0] - 2026-12-25

### Added
- "Harga di tokoku beda": enter your own price, shipping, service fee and voucher, or the monthly rent. Costs, ranking, budget status and map are recomputed in the browser without the AI, and Otti's price can be restored. These prices never enter the shared cache (`src/lib/user-price.ts`).
- "Kenapa skornya segini?" shows the checklist answers behind each score.
- "Beda tipis" when the best scores are less than 5 points apart, also on the PNG report.
- "Aman dibeli?" for skincare: product names are compared with BPOM's list of problem cosmetics of 13 July 2026, with links to check BPOM and halal registration. Exact matches are flagged and scored low; similar names are only marked for checking (`src/lib/bpom.ts`).
- "Harga lama, per ..." on prices from pages that are two or more months old.

### Changed
- Scores are computed in code from 5–6 checklist questions per category and the costs, instead of being written by the AI (`src/lib/scoring.ts`). Presets keep their own scores.
- The PNG report lists Otti's pick first, like the page.
- Comparisons cached by earlier versions are no longer reused, because they have no checklist.

### Fixed
- Headlines that contradict the ranking, or call the costlier product cheaper, are replaced.

## [1.3.0] - 2026-12-25

### Added
- "Biaya 12 bulan": the total spend over 12 months of normal use, computed in code with its assumptions shown (refills, recurring and one-time costs). When the lifetime of a product is unknown, prices are compared per content, or not ranked at all if the units differ (`src/lib/cost.ts`).
- Budget status per product, computed instead of written by the AI. A recommendation over budget is replaced by the best one that fits (`src/lib/budget.ts`).
- "Cek harganya di [n]" links a price to the pages behind it, only when a grounded sentence states that price for that product. Other prices are marked "Harga belum terverifikasi" (`src/lib/evidence.ts`).
- The date on which prices were checked.
- One log line per AI request with timing, tokens, searches and cost basis, without user input (`src/lib/request-log.ts`).
- GitHub Actions run lint, tests and the build on every push without calling the AI.
- 15 eval cases with reference prices and a scorer (`evals/`).

### Changed
- The AI is asked for the current price of the exact variant, the rent period, and facts that come from the text or a search result.
- Comparisons cached by earlier versions are no longer reused, because their costs were computed differently.

### Fixed
- When the price on the card and the AI's number for the maths clash, such as an extra zero, the price on the card is used. Rent without a clear period shows "Belum bisa dihitung" instead of a wrong total.
- Pages about complaints or a different product no longer count as proof of a price.
- Products that were not found no longer show sources.
- Quoted ad claims that do not appear in pasted text are replaced by "Klaim iklannya belum ketemu" when the product has no web source.

## [1.2.0] - 2026-12-23

### Added
- "Kamu tim mana?" poll on shared pages, with one vote per device and results shown only after voting (`/api/share/[id]/vote`).
- "Adu versi kamu" / "Cariin versi kamu" on shared pages, which fills in the form without starting the AI.
- "Coba audit lagi" repeats only the audit when it failed or missed a product (`/api/compare/audit`).
- "Adu sekarang" adds the Wildcard pick to the comparison.

### Changed
- Share links (`/c/[id]`) now contain only the product names or search request, priority and budget that the sender reviews first. New links expire after 90 days and are not indexed. Links made earlier still open but show product names only.
- `Simpan PNG` now uses `POST /api/card`, which stores nothing.
- The "Terverifikasi" badge is now "Ada sumber [1] [2]", where each number opens its own source, and Wildcard prices are labelled "Belum dicek harganya".
- Gemini calls have a time limit and at most one retry for temporary errors or empty replies (`src/lib/ai-call.ts`), and use the supported thinking levels. AI routes may run for up to 120 seconds.
- Daily limits now apply to creating share links, PNG reports and votes.

### Fixed
- Failed or partial audits are no longer shown as final results or saved to the shared cache.
- A source is linked only when it names the exact product, so an A55 article is no longer cited for an A35 (`src/lib/source-match.ts`).
- Adding a product no longer fails when Gemini returns a map position outside the allowed range. Compare, add and discover share `sanitizeProductItem()`, and the add prompt now explains the map axes.
- The server's error message is no longer replaced by a generic connection error, and a reply to an older request can no longer overwrite a newer one.

### Removed
- Read-only result pages for shared links and the `/api/share/[id]/card` route.

## [1.1.3] - 2026-12-23

### Security
- Capped per-IP quota refunds at 2 per day (`refundIpQuota()` in `src/lib/storage.ts`) so one visitor can no longer drain the global daily quota with requests that fail on purpose.
- Locked VIP code checks for an IP after 10 wrong codes in a day (`checkVipCode()`), and left `VIP_CODES` empty in `.env.example` so the placeholder is not a working code.

### Changed
- Error messages only say the quota was not used when it was actually refunded.
- "Cek bareng Otti" is disabled in photo mode while screenshots are still being compressed.

### Fixed
- Long scrolling screenshots stay readable: images are now sized by shorter side and total area (`src/lib/screenshot-size.ts`) instead of longest side, with stepped JPEG quality to stay within the payload limit.
- Screenshots added or deleted while others are being compressed are no longer lost or restored.
- A saved VIP code that is no longer valid is removed from the browser session.

## [1.1.2] - 2026-12-23

### Security
- Removed VIP code hint from public `/api/quota` error message and replaced example VIP codes in `.env.example` with a placeholder.

### Fixed
- Hashed entire screenshot `base64` payloads via `hashImageBase64()` (`src/lib/image-hash.ts`) instead of only the first 2,000 characters, preventing cross-image cache collisions.
- Added pure `sanitizeCostData()` (`src/lib/tco.ts`) across Pass 1, incremental contender, and discovery flows so `0` or `null` on optional positive fields no longer fails Zod validation.
- Added per-IP quota refund (`refundIpQuota()` in `src/lib/storage.ts`) when Pass 1 or `/api/discover` fails before delivering results (leaving global cost caps intact and syncing refunded quota via SSE `error` events).
- Fixed remaining mojibake characters across `src/lib/gemini.ts`.
- Added browser-side canvas screenshot compression (max 1600px JPEG, 3.8 MB payload guard) and HTTP `413` handling in `CekDuluApp.tsx`.

### Removed
- Removed unused legacy `POST /api/compare` route (`src/app/api/compare/route.ts`), `generateComparisonWithGemini()`, and `SYSTEM_INSTRUCTION` in favor of the unified `/api/compare/stream` pipeline.

## [1.1.1] - 2026-12-20

### Fixed
- Mapped missing `Tech` (`#F0F5FC`) and `Living` (`#EFF7F3`) preset card backgrounds to Pop-Bento Noir dark tokens in `src/lib/swatch.ts`, added a safe `light-dark()` fallback for unlisted swatches, and added a unit test in `src/lib/tco.test.ts` to prevent regressions.

## [1.1.0] - 2026-12-20

### Added
- **Pop-Bento Noir Dark Mode** (`src/app/globals.css`, `src/lib/swatch.ts`): carbon dark palette (`#111315` / `#191C20` / `#1D2229`, bone ink `#F5F6F8`, slate borders `#444C56`, Cobalt `#4676F5`, Ochre `#F0D27F`, adaptive card swatches, and native dark scrollbars/controls via `color-scheme` + `light-dark()`).
- Persistent header **Dark / Light toggle** (`src/components/ThemeToggle.tsx`) on both `/` and `/c/[id]` with `localStorage` persistence, cross-tab `storage` sync, and synchronous pre-paint FOUC prevention in `src/app/layout.tsx`.

## [1.0.1] - 2026-12-20

### Security
- Enforced `Content-Security-Policy` via `headers()` in `next.config.ts` (preserving Next.js 16 PPR / Cache Components, allowing `data:`/`blob:` for screenshot previews & full-report PNG downloads, omitting `'unsafe-eval'` in production, and enabling `upgrade-insecure-requests`).
- Added HTTP security headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and production `Strict-Transport-Security`.

## [1.0.0] - 2026-12-20

### Added
- Permanent shareable comparison snapshots (`/c/[id]`) persisted in Cloud Firestore via `POST /api/share` with interactive read-only viewing (`Cards`, `Tabel`, `Map`, vibe switchers, `Bongkar` drawers) and friendly `not-found.tsx` handling.
- Dynamic `1200×630` Pop-Bento OpenGraph & Twitter preview cards per comparison (`/c/[id]/opengraph-image`, `/c/[id]/twitter-image`).
- Direct full-report portrait infographic PNG download (`Simpan PNG` via `GET /api/share/[id]/card`) featuring winner verdict, contender breakdown, pros/minus, 3–6 month issues, `Bongkar Iklan vs Aslinya`, score pills, and optional personal recommendation / Wildcard.
- Single-source live version badge (`v1.0.0`, synced directly from `package.json` via `src/lib/version.ts`) displayed in the footer across `/` and `/c/[id]`.

### Changed
- Promoted Otti to stable production release `v1.0.0`, renamed package metadata from `cekdulu` to `otti`, and updated `README.md` to reflect the complete Smart Compare architecture.

### Removed
- Deleted unused Next.js starter SVGs (`file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg`) from `public/`.

## [0.6.0] - 2026-12-20

### Added
- Two-Pass Agentic Compare pipeline (`generateComparisonTwoPassWithGemini` in `src/lib/gemini.ts`): Pass 1 Fact Researcher (`googleSearch` + optional `urlContext`) followed by Pass 2 Cynical Auditor (`0` extra search queries, JSON mode + light thinking budget) for sharper overclaim audits and faster time-to-first-cards.
- Progressive Server-Sent Events endpoint `POST /api/compare/stream` streaming `stage`, `facts_ready`, and `audit_ready` events while preserving pre-stream HTTP 400/422/429 validation and 7-day Firestore caching.
- Pure `mergeAuditIntoDataset()` helper in `src/lib/tco.ts` + unit test in `src/lib/tco.test.ts` guaranteeing Pass 2 never overrides deterministic `scores.hemat`, `coords.x`, or verified `citation` badges.
- Progressive streaming UI in `CekDuluApp.tsx` and `ComparisonWorkspace.tsx` displaying real Pass 1 cards immediately alongside a live `Tahap 2/2` audit banner before hydrating the final verdict, `Bongkar` overclaims, Wildcard, and clarifier chips in place.

## [0.5.0] - 2026-12-20

### Added
- Deep URL reading via Vertex AI `urlContext` alongside `googleSearch` for open, non-gated brand/store/review URLs (`src/lib/link-resolver.ts`, `src/lib/gemini.ts`).
- Incremental contender addition (`+ Tambah penantang`, up to 4 items) via `POST /api/compare/add` with `mergeContenderIntoDataset()` preserving existing citation indices and recalibrating TCO across all items.
- 1-tap Smart Clarifier chips (`clarifierQuestions`) to sharpen recommendations via `/api/recommend` with zero extra search queries.
- Bounded 3-turn follow-up Q&A (`Tanya lanjutan ke Otti`) via `POST /api/compare/ask` with WhatsApp-style thinking indicator (`Otti lagi mikir • • •`) and typewriter reveal animation.
- Unit tests for `mergeContenderIntoDataset()` and `isOpenReadableUrl()` in `src/lib/tco.test.ts`.

## [0.4.0] - 2026-12-20

### Added
- Deterministic unit-cost and 12-month TCO engine (`src/lib/tco.ts`) with unit tests (`src/lib/tco.test.ts`, `npm test`) to calibrate `hemat` scores and Sweet Spot 2D Map `x` coordinates monotonically.
- Per-item verified citation badges (`Terverifikasi [1]` / `Estimasi Otti`) mapped from Vertex AI `groundingMetadata.groundingSupports`.
- Category-aware comparison rubric, `variantAssumed` labels + `variantWarning` banner, 3–6 month long-term failure-mode notes (`longTermIssues`), and selective `WILDCARD OTTI` (`sleeperPick`) banner.
- Append-mode screenshot upload with Pop-Bento thumbnail previews and cart/checkout auditing prompt in photo mode.

### Changed
- Bumped Firestore comparison cache prefix to `cmp_v2_` while retaining full backward compatibility for legacy `v0.3.x` cached documents.

## [0.3.4] - 2026-12-16

### Added
- Custom Otti `icon.png` (`64×64`), `apple-icon.png` (`180×180`), and `1200×630` Pop-Bento `opengraph-image.jpg` / `twitter-image.jpg` social preview cards.
- Absolute `metadataBase`, `openGraph`, and `twitter` (`summary_large_image`) metadata in `src/app/layout.tsx`.

### Changed
- Replaced the default Next.js `src/app/favicon.ico` with a multi-size Otti badge favicon.

## [0.3.3] - 2026-12-16

### Fixed
- Added `@google-cloud/firestore` to `serverExternalPackages` in `next.config.ts` so Turbopack preserves `protobufjs` runtime reflection on Vercel.
- Enabled `ignoreUndefinedProperties: true` and atomic `FieldValue.increment(1)` on the Cloud Firestore client in `src/lib/storage.ts`.

## [0.3.2] - 2026-12-16

### Fixed
- Used scheme-less STS provider resource name (`//iam.googleapis.com/...`) in `src/lib/gcp-auth.ts` while retaining `https://iam.googleapis.com/...` as the Vercel OIDC JWT `aud` claim for GCP STS token exchange.

## [0.3.1] - 2026-12-16

### Fixed
- Removed example code placeholder from the VIP Pass input field in `VipModal.tsx`.
- Removed public hardcoded fallback VIP codes in `src/lib/storage.ts` when `VIP_CODES` is unset.
- Guarded local ADC fallback in `src/lib/gemini.ts` from executing inside Vercel serverless functions.

## [0.3.0] - 2026-12-16

### Added
- Keyless Vercel OIDC + GCP Workload Identity Federation (WIF) authentication helper (`src/lib/gcp-auth.ts`) using `@vercel/oidc` and `IdentityPoolClient`.
- Keyless WIF auth support for Vertex AI in `src/lib/gemini.ts` and Cloud Firestore (`preferRest: true`) in `src/lib/storage.ts`.
- 60-second serverless function timeout (`maxDuration = 60`) on `/api/compare`, `/api/discover`, and `/api/recommend`.
- WIF environment variable documentation in `.env.example`.

## [0.2.1] - 2026-12-16

### Added
- MIT `LICENSE` file for David Putra Herlambang.

### Changed
- Removed the `Deploying to Vercel` section from `README.md` and added a `License` section.

## [0.2.0] - 2026-12-16

### Added
- Interactive 64×64 pixel-art Otti desktop pet overlay (`OttiPetOverlay`) with 60fps DOM-ledge patrol, drag-and-drop gravity physics, idle snooze, loading detective loop, quick-poke cycles, and reactive app-event triggers (`Bongkar`, `SKIP DULU!`, Verdict, VIP).
- 48-frame 64×64 RGBA pixel-art sprite sheet (`public/sprites/otti/otti-sheet.png`) and Aseprite JSON-array metadata (`public/sprites/otti/otti-sheet.json`) covering 13 animation tags.
- `[data-otti-ledge]` card anchors, reaction event wiring, and visibility toggle in `CekDuluApp`, `ComparisonWorkspace`, and `globals.css`.
- Pixel-art sprite specification (`otti-aseprite-sprite-handoff.md`).
- Git branching, Semantic Versioning (`MAJOR.MINOR.PATCH`), Conventional Commits, and release checklist rules in `AGENTS.md`.

## [0.1.0] - 2026-12-16

### Added
- Initial Otti AI product comparator and discovery web app with Pop-Bento design system, Vertex AI Gemini grounding, preset re-ranking, personal recommendations, link resolver, rate limiting, and VIP modal.
