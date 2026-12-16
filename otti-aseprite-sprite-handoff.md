# Otti Pixel-Art Mascot — Aseprite Sprite Handoff Spec

> [!IMPORTANT]
> **Handoff Target:** Pixel-art / Aseprite AI Agent (Aseprite Lua/MCP, sprite generator, or pixel artist)
> **Character:** **Otti** — an adorable, sharp-eyed **Asian Small-Clawed Otter** with chaotic little-sibling Gen-Z energy who walks across web UI cards, gets feisty when picked up/dragged, and aggressively hunts down marketing overclaims & hidden costs.
> **Destination Folder in Repo:** `public/sprites/otti/`

---

## 1. Visual Character Reference

Maintain Otti's exact silhouette, proportions, and facial personality from the locked brand illustrations: round small otter ears, warm coffee-brown fur, soft cream cheeks & belly, expressive dark navy eyebrows, tiny nimble paws, and a **Deep Klein Cobalt (`#1E40AF`) magnifying glass**.

````carousel
![Otti Skeptical Avatar Reference](/C:/Users/PC SAYA/.gemini/antigravity/brain/2847c691-7f5a-4be9-8645-b3dbbe5521b8/otti_otter_avatar_v2_1797363339643.jpg)
<!-- slide -->
![Otti Detective Inspection Reference](/C:/Users/PC SAYA/.gemini/antigravity/brain/2847c691-7f5a-4be9-8645-b3dbbe5521b8/otti_detective_inspection_v2_1797363333854.jpg)
````

---

## 2. Technical Aseprite & Canvas Specification

| Property | Locked Standard | Why |
| :--- | :--- | :--- |
| **Base Frame Size** | **`64 × 64 px`** *(upgraded from 48×48)* | Gives enough pixel budget for Otti's broad chubby otter cheeks, low-set side ears, whiskers, furrowed eyebrows, smooth pear body, tapered tail, and Cobalt magnifying glass. Scales crisply at `1.5×` (`96 × 96 px`) on desktop and `1.25×` (`80 × 80 px`) on mobile. |
| **Pixel Scaling in Web** | Crisp CSS scaling (`image-rendering: pixelated; image-rendering: crisp-edges;`) | Zero blurry anti-aliasing. |
| **Color Mode** | **RGBA (32-bit)** with transparent background (`#00000000`) | Clean overlay on top of Warm Paper (`#F6F5F0`), White cards, Ochre, Sky, Rose, and Sage surfaces. |
| **Outline Style** | **1 px solid `#141B29`** (Deep Navy-Charcoal — matches the `1.5px solid #141B29` Pop-Bento card borders!) | Zero pure `#000000` black; zero anti-aliased soft edges/halos; avoid jagged double-pixel corners ("jaggies"). |
| **Ground Anchor / Pivot** | **Bottom-center `(x: 32, y: 61)`** — feet rest consistently at `y = 61` (leaving 3 px bottom margin for shadow/squash) | Ensures Otti stands flush on top of card borders without floating or sinking between animations. |
| **Facing Direction** | **Default facing RIGHT** (`→`) | Web runtime flips horizontally via `transform: scaleX(-1)` for walking left (`←`) — halves required frames! *(Keep magnifying glass & props readable when flipped.)* |
| **Export Format** | 1 `.aseprite` master file (with tagged animations) **OR** individual horizontal strip `.png` files + `spritesheet.json` (Aseprite JSON Hash/Array format) | Plug-and-play into Next.js CSS/Canvas sprite player. |

---

## 3. Locked 16-Color Pop-Bento Pixel Palette

> [!CAUTION]
> **Strictly ZERO violet, purple, magenta, or neon colors.** Every pixel must stay inside this 16-color ramp so Otti blends natively with the web app's Cobalt, Warm Paper & Ochre Pop-Bento design system.

| Group | Role | HEX | Usage |
| :--- | :--- | :--- | :--- |
| **Ink** | Primary Outline & Eyes | `#141B29` | 1 px outer contour, pupils, whiskers, eyebrows |
| **Fur** | Deep Fur Shadow | `#5C3B28` | Under-chin, tail underside, back leg shadow |
| **Fur** | Base Otter Fur | `#8B5E42` | Main body, head, ears, tail |
| **Fur** | Warm Fur Highlight | `#B07D5B` | Top of head, ear rims, shoulder light |
| **Belly** | Cream Shadow | `#DCC8A8` | Belly/cheek fold shadow |
| **Belly** | Warm Cream | `#F5E7CE` | Cheeks, muzzle, belly patch |
| **Cobalt** | Deep Cobalt Shadow | `#1E3A8A` | Magnifying glass rim shadow, handle shade |
| **Cobalt** | Primary Klein Cobalt | `#1E40AF` | Magnifying glass frame & handle |
| **Glass** | Lens Tint | `#A8D5CE` | Magnifying glass translucent blue-teal glass |
| **Glass** | Specular White | `#FFFFFF` | Eye catchlights, lens shine, receipt paper |
| **Accent** | Warm Ochre | `#F3E4B8` | Exclamation sparks, alert stars, paper shadow |
| **Accent** | Rich Ochre | `#D9A74A` | Bright gold sparkle / badge highlight |
| **Accent** | Muted Teal | `#0F766E` | Positive check sparkle, happy accent |
| **Accent** | Dusty Rose | `#C84B5F` | Angry blush / red-flag alert mark / nose highlight |
| **Neutral** | Paper Line | `#647084` | Receipt text lines, tiny dust puffs |
| **Neutral** | Soft Paper | `#F6F5F0` | Receipt paper body, sweat drop highlight |

---

## 4. Proposed Animation State Manifest (12 States in 3 Tiers)

To keep generation fast and consistent, animations are prioritized into **3 tiers**. Start with **Tier 1 + Tier 2** for the interactive desktop-pet experience, then add **Tier 3** for reactive app-event moments.

### Tier 1 — Core Movement & Presence (MVP Required)

| # | Tag / Filename | Frames | Timing | Loop | Pose & Pixel Direction | Web Trigger |
| :--- | :--- | :---: | :---: | :---: | :--- | :--- |
| 1 | `idle` | 4 | 220 ms | Loop | Standing alert on hind/four paws, subtle 1 px chest breathing, ears twitching on frame 3, quick eye blink on frame 4. | Default resting state on a card edge |
| 2 | `walk` | 6 | 110 ms | Loop | Bouncy quadruped/toddling otter patrol walk facing right (`→`), tail bobbing gently, tiny nimble paws stepping with clear contact/passing/up/down silhouettes. | Patrolling along header or card top borders |
| 3 | `search_walk` | 6 | 130 ms | Loop | **Signature Otti move:** Leaning forward with furrowed eyebrows, holding the Cobalt `#1E40AF` magnifying glass out in front, scanning closely as he creeps forward. | Active during Stage 2 **Loading / Scanning** & `/api/discover` |
| 4 | `search_inspect` | 4 | 160 ms | Loop | Stationary intense inspection: magnifying glass raised right over one eye (eye looks enlarged behind glass!), squinting other eye, tiny `!` ochre spark popping above head on frames 3–4. | Active during Loading step 2–3 or inspecting overclaims |

### Tier 2 — Direct User Interaction & Physics (Drag-and-Hold Pet Behavior)

| # | Tag / Filename | Frames | Timing | Loop | Pose & Pixel Direction | Web Trigger |
| :--- | :--- | :---: | :---: | :---: | :--- | :--- |
| 5 | `grab_start` | 2 | 70 ms | Once | Surprised pop! Eyes wide (`O_O`), ears flattened slightly, body stretches vertically (+2 px) as the cursor grabs him by the scruff. | `onPointerDown` + drag threshold |
| 6 | `dragged` | 4 | 110 ms | Loop | **Dangling in mid-air!** Held up by scruff/back, body hanging slightly elongated, cute annoyed furrowed brows, tiny front & back paws kicking/wiggling helplessly, tail swaying left–right with drag velocity. | While user holds & drags Otti across screen |
| 7 | `fall` | 2 | 120 ms | Loop | Released mid-air: paws splayed outward, ears blown up slightly, determined/panicked expression while dropping toward nearest card top edge. | `onPointerUp` while above a card ledge |
| 8 | `land` | 3 | 85 ms | Once | Tactile squash-and-stretch landing: Frame 1 = wide squash (`-3 px` height, `+3 px` width + 2 tiny `#647084` dust puffs at feet); Frame 2 = slight rebound; Frame 3 = settle back to `idle`. | Touchdown onto card border or viewport bottom |

### Tier 3 — Personality & App-Event Reactions (Portfolio "Wow" Factor)

| # | Tag / Filename | Frames | Timing | Loop | Pose & Pixel Direction | Web Trigger |
| :--- | :--- | :---: | :---: | :---: | :--- | :--- |
| 9 | `poke_react` | 4 | 95 ms | Once | Quick tap/click without dragging: Otti jumps 3 px with a cute surprised squeak/blush mark (`#C84B5F`) or suspicious side-eye glare, then settles. | Single click/tap on Otti |
| 10 | `bs_alert` | 5 | 110 ms | Loop (×2) | **Anti-Bullshit / Overclaim Reaction:** Otti stomps tiny paw furiously, furrowed eyebrows, waving magnifying glass with a crisp Dusty Rose `#C84B5F` `!` or `X` pop mark overhead. | User clicks **`Bongkar`** (overclaim) or **Anti-FOMO Warning (`SKIP DULU!`)** appears |
| 11 | `celebrate` | 4 | 130 ms | Loop (×2) | Happy little otter hop with both tiny paws raised, bright eyes (`^ ^`), Teal `#0F766E` & Ochre `#F3E4B8` sparkles popping around him. | **`PILIHAN OTTI BUAT KAMU`** verdict appears or VIP Pass unlocked |
| 12 | `sit_snooze` | 4 | 380 ms | Loop | Cozy curled/sitting otter tucking paws, eyelids drooping, tiny pixel `z` floating upward gently (wakes up immediately to `idle` if user scrolls or types!). | User idle > 30 seconds |

> [!TIP]
> **Optional Bonus State (`edge_peek`, 4 frames):** When Otti walks to the far edge of a Pop-Bento card, he leans over the corner looking down curiously for 1 second before turning around — makes him feel genuinely aware of the DOM layout!

---

## 5. Improved Master & Refinement Prompt (64×64 px + Strict Otter Anatomy Fix)

> [!WARNING]
> **Critical Pipeline Rule:** Do **NOT** draw Otti using programmatic primitives (`drawEllipse` / `drawRect` / raw Lua pixel loops) — that produces stiff bear/beaver silhouettes. Instead, either use **reference-guided image generation → Nearest-Neighbor downsample to `64×64` + Aseprite indexed palette cleanup**, OR hand-pixel directly over the `otti-avatar.jpg` & `otti-inspect.jpg` reference underlay in Aseprite.

Copy and paste the prompt block below directly to your AI agent:

```markdown
REJECT the previous draft — it looks like a boxy bear/beaver drawn from primitive shapes, NOT an Asian Small-Clawed Otter. Redo Otti completely at **64×64 px per frame** following these strict anatomy & craft rules.

### Mandatory Otter Anatomy Fixes (Compare against `otti-avatar.jpg` & `otti-inspect.jpg`)
1. **HEAD & EARS (NO Bear/Mouse Ears!):**
   - Draw a **wide, gently domed chubby otter head** (wider than tall, ~28–30 px wide × 22 px tall) in **3/4 view**.
   - Ears MUST be **tiny, low-set rounded ear nubs placed on the UPPER SIDES of the head** (around 10 o'clock and 2 o'clock), NEVER perched on top like a bear or mouse.
2. **FACE & EXPRESSION (NO Gopher Snout / Empty Dot Eyes!):**
   - Broad, soft **cream lower-cheek & muzzle mask (`#F5E7CE`)** curving up across both cheeks.
   - Centered dark **oval otter button nose (`#141B29`)** with a cute **`:3` curved mouth** (closed confident smirk or determined pout — NO gaping side beaver mouth).
   - **Expressive anime/indie-game pixel eyes** (3×4 px dark `#141B29` oval with crisp 1 px `#FFFFFF` top-left catchlight) + **angled dark eyebrows** that convey Otti's sharp, skeptical, cute-feisty personality.
   - Include **2–3 thin crisp whiskers** on each cheek.
3. **BODY & LIMBS (NO Box Torso / Floating Stick Feet!):**
   - **Continuous sleek pear-shaped chibi otter body** — head blends smoothly into a chubby cream-bellied torso with **NO hard horizontal neck-cut outline** separating head from body.
   - Short, rounded, firmly attached **otter limbs & tiny nimble paws** (no detached floating flippers!).
   - **Thick, smooth, gently tapering otter tail** curving cleanly out from the lower back (zero jagged zigzag edges!).
4. **VISUAL QUALITY BENCHMARK:**
   - Match the polish of **Stardew Valley / Pokémon GBA / MapleStory / high-craft 16-bit indie game sprites**: clean curved outlines, intentional 2–3 tone cluster shading (no noisy pillow-shading or random stray pixels), and immediate readability at 1× (`64×64`) and 2× (`128×128`).

### Workflow Requirement
- **DO NOT** approximate the character with code-generated geometric circles/rectangles in Lua/Python.
- **DO** generate from the visual reference (`public/otti-avatar.jpg` and `public/otti-inspect.jpg`) onto a clean uniform grid, then import into Aseprite at **`64×64 px` per frame**, quantize to the locked **16-color Pop-Bento palette** below, clean the 1 px `#141B29` outline & alpha transparency (`#00000000`), and align feet cleanly at **`y = 61`** (pivot `x = 32, y = 61`), facing **RIGHT (`→`)**.

### Locked 16-Color Pop-Bento Palette (ZERO violet/purple/neon)
- Ink/Outline: `#141B29`
- Fur ramp: `#5C3B28` (shadow), `#8B5E42` (base), `#B07D5B` (highlight)
- Cream ramp: `#DCC8A8` (shadow), `#F5E7CE` (base)
- Cobalt Magnifying Glass: `#1E3A8A` (shadow), `#1E40AF` (base), `#A8D5CE` (lens), `#FFFFFF` (shine)
- Accents: `#F3E4B8` (ochre), `#D9A74A` (gold), `#0F766E` (teal), `#C84B5F` (dusty rose), `#647084` (dust/lines), `#F6F5F0` (paper)

### Validation Gate BEFORE Generating All 12 Animations
1. **FIRST**, produce ONLY a **2-frame `idle` test** (`64×64 px`) and a **4-frame `walk` test** (`64×64 px`) and show them scaled up `4×` (`nearest-neighbor`) for visual approval.
2. Only after the otter silhouette, face, ears, tail, and walk cycle are approved, proceed to the remaining animations (`search_walk`, `search_inspect`, `grab_start`, `dragged`, `fall`, `land`, `poke_react`, `bs_alert`, `celebrate`, `sit_snooze`).

### Aseprite CLI Export Command
```bash
aseprite -b otti.aseprite \
  --sheet public/sprites/otti/otti-sheet.png \
  --data public/sprites/otti/otti-sheet.json \
  --sheet-type rows \
  --format json-array \
  --list-tags \
  --trim=false
```
```

---

## 6. Web Integration Contract (For Our Next.js App)

Once your AI agent drops the exported sprite sheet(s) into `e:\Development\cekdulu\public\sprites\otti\`, here is the exact file & state-machine contract our React component (`<OttiPetOverlay />`) will consume:

### Expected Output Structure
```text
public/sprites/otti/
├── otti.aseprite          # Master editable source file (optional in repo or tracked if small)
├── otti-sheet.png         # Combined sprite sheet (rows = animation tags, cols = frames, 48x48 each)
└── otti-sheet.json        # Aseprite JSON metadata (frame coords, duration ms, frameTags)
```
*(If your agent exports separate strip PNGs like `otti_walk.png`, `otti_dragged.png`, etc., our React component can also load per-animation strips seamlessly using a tiny `manifest.json`.)*

### Interaction State Machine (React + DOM Ledge Physics)
```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> walk: random patrol timer (3-6s)
    walk --> idle: reached card edge / pause
    idle --> sit_snooze: user idle > 30s
    sit_snooze --> idle: scroll / click / keypress

    idle --> grab_start: pointerDown + drag
    walk --> grab_start: pointerDown + drag
    sit_snooze --> grab_start: pointerDown + drag
    grab_start --> dragged: animation complete (140ms)
    dragged --> fall: pointerUp
    fall --> land: hit card top border or viewport floor
    land --> idle: animation complete (255ms)

    idle --> poke_react: quick click/tap
    poke_react --> idle: animation complete

    idle --> search_walk: app stage === "loading"
    search_walk --> search_inspect: loadStep >= 2
    search_inspect --> celebrate: verdict === "recommended"
    search_inspect --> bs_alert: verdict === "skip_warning"
    idle --> bs_alert: user clicks "Bongkar" overclaim
```

### DOM Ledge Detection (Walking on Top of Components)
- Target ledges via a clean `data-otti-ledge` attribute placed on our key Pop-Bento boxes (Main Composer card, Control Deck, Verdict Card, Summary Cards).
- On mount, resize, and scroll, measure `getBoundingClientRect()` of visible `[data-otti-ledge]` elements so Otti:
  - Patrols smoothly from `ledge.left + 12` to `ledge.right - 12`, standing right on `ledge.top` (`y = ledge.top - renderedHeight + 4px`).
  - When dragged and dropped anywhere on screen, falls vertically with light gravity (`~1400 px/s²`) and lands cleanly on the **nearest `[data-otti-ledge]` directly below him** (or the bottom of the viewport if none is below)!
  - Includes a small **quiet toggle** (optional hide/show Otti pill or double-tap to park Otti) so users on small mobile screens never feel blocked from tapping buttons.
