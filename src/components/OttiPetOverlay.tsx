"use client";

import { useEffect, useRef, useState } from "react";
import spriteMeta from "../../public/sprites/otti/otti-sheet.json";

export type OttiAnimTag =
  | "idle"
  | "walk"
  | "search_walk"
  | "search_inspect"
  | "grab_start"
  | "dragged"
  | "fall"
  | "land"
  | "bs_alert"
  | "bs_sus"
  | "bs_shock"
  | "celebrate"
  | "sit_snooze";

const BS_VARIANTS: Array<{
  tag: "bs_alert" | "bs_sus" | "bs_shock";
  durationSec: number;
  defaultBubble: string;
}> = [
  {
    tag: "bs_alert",
    durationSec: 1.8, // 2 full 8-frame stomp & scold cycles (2 * 900ms)
    defaultBubble: "Tuh kan, klaim iklannya doang manis!",
  },
  {
    tag: "bs_sus",
    durationSec: 1.24, // 1 full skeptical chin-think -> squint -> '!' arc
    defaultBubble: "Hmm... mencurigakan banget nih klaimnya!",
  },
  {
    tag: "bs_shock",
    durationSec: 1.34, // 1 full O_O shock -> > < cringe -> outrage -> grumpy huff
    defaultBubble: "Hah?! Seriusan iklannya bilang gitu?!",
  },
];

export interface OttiReactionEvent {
  id: number;
  tag: "bs_alert" | "celebrate";
  bubble?: string;
}

interface OttiPetOverlayProps {
  stage: "input" | "loading" | "result";
  loadStep: 1 | 2 | 3;
  reaction: OttiReactionEvent | null;
  enabled: boolean;
}

interface FrameDef {
  x: number;
  y: number;
  w: number;
  h: number;
  duration: number;
}

const SHEET_W = spriteMeta.meta.size.w; // 256
const SHEET_H = spriteMeta.meta.size.h; // 768
const SHEET_URL = `/sprites/otti/otti-sheet.png?v=${SHEET_W}x${SHEET_H}-${spriteMeta.frames.length}`;
const FRAME_SIZE = spriteMeta.meta.frameSize.w; // 64
const FOOT_Y_RATIO = spriteMeta.meta.anchor.y / FRAME_SIZE; // 62 / 64

const FRAMES_BY_TAG: Record<OttiAnimTag, FrameDef[]> = (() => {
  const map = {} as Record<OttiAnimTag, FrameDef[]>;
  for (const tag of spriteMeta.meta.frameTags) {
    const list: FrameDef[] = [];
    for (let i = tag.from; i <= tag.to; i++) {
      const f = spriteMeta.frames[i];
      list.push({
        x: f.frame.x,
        y: f.frame.y,
        w: f.frame.w,
        h: f.frame.h,
        duration: f.duration,
      });
    }
    map[tag.name as OttiAnimTag] = list;
  }
  return map;
})();

const POKE_LINES = [
  "Eh jangan colek-colek, lagi mantau iklan!",
  "Heh, budget aman gak tuh?",
  "Kalo overclaim langsung Otti sentil!",
  "Cek dulu biar gak nyesel checkout!",
  "Sini lempar barangnya, Otti cekin!",
];

const DRAG_LINES = [
  "Woi turunin Otti!!",
  "Heh lepasin, kaki Otti gantung!",
  "Mau ditaruh mana nih?!",
  "Awas jatuhin Otti ya!",
];

const SEARCH_LINES = [
  "Hmm, cek biaya aslinya dulu...",
  "Bentar, klaim ini mencurigakan...",
  "Lagi ngintip review asli orang...",
  "Awas kalo cuma menang gimmick!",
];

function getVisibleLedges(): Array<{ el: HTMLElement; rect: DOMRect }> {
  const nodes = Array.from(
    document.querySelectorAll<HTMLElement>("[data-otti-ledge]")
  );
  const vh = window.innerHeight;
  const vw = window.innerWidth;
  return nodes
    .map((el) => ({ el, rect: el.getBoundingClientRect() }))
    .filter(
      ({ rect }) =>
        rect.width >= 120 &&
        rect.height >= 40 &&
        rect.top >= 64 &&
        rect.top <= vh - 24 &&
        rect.right > 20 &&
        rect.left < vw - 20
    );
}

export function OttiPetOverlay({
  stage,
  loadStep,
  reaction,
  enabled,
}: OttiPetOverlayProps) {
  const [renderSize, setRenderSize] = useState(96);
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 120, y: 220 });
  const [facing, setFacing] = useState<"right" | "left">("right");
  const [anim, setAnim] = useState<OttiAnimTag>("idle");
  const [frameIdx, setFrameIdx] = useState(0);
  const [bubble, setBubble] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  // Mutable simulation state for smooth 60fps rAF loop without re-binding listeners
  const simRef = useRef({
    x: 120,
    y: 220, // y = feet position on screen (viewport coords)
    vx: 0,
    vy: 0,
    facing: "right" as "right" | "left",
    anim: "idle" as OttiAnimTag,
    ledgeEl: null as HTMLElement | null,
    ledgeOffsetX: 48,
    stateTimer: 2.2,
    lastUserActivity: 0,
    dragging: false,
    pointerId: -1,
    downClientX: 0,
    downClientY: 0,
    dragMoved: false,
    grabElapsed: 0,
    reactionRemaining: 0,
    pokeIndex: 0,
    dragIndex: 0,
    searchIndex: 0,
    bsVariantIndex: 0,
    stage: stage,
    loadStep: loadStep,
    renderSize: 96,
    pendingAnim: null as OttiAnimTag | null,
    pendingBubble: null as { text: string; ms: number } | null,
  });

  const bubbleTimerRef = useRef<number | null>(null);

  function showBubble(text: string, ms = 2500) {
    setBubble(text);
    if (bubbleTimerRef.current) {
      window.clearTimeout(bubbleTimerRef.current);
    }
    bubbleTimerRef.current = window.setTimeout(() => {
      setBubble(null);
    }, ms);
  }

  // Keep latest stage/loadStep in ref; rAF loop picks up transitions cleanly
  useEffect(() => {
    const s = simRef.current;
    const prevStage = s.stage;
    s.stage = stage;
    s.loadStep = loadStep;

    if (!enabled) return;

    if (stage === "loading") {
      if (prevStage !== "loading") {
        s.dragging = false;
        s.reactionRemaining = 0;
        s.pendingAnim = "search_walk";
        s.stateTimer = 1.6;
        // Snap Otti onto the loading card ledge once it mounts
        window.setTimeout(() => {
          const ledges = getVisibleLedges();
          if (ledges.length > 0) {
            const target = ledges[0];
            s.ledgeEl = target.el;
            s.ledgeOffsetX = Math.min(
              target.rect.width - 44,
              Math.max(44, target.rect.width * 0.25)
            );
            s.x = target.rect.left + s.ledgeOffsetX;
            s.y = target.rect.top;
          }
        }, 60);
      }
    } else if (prevStage === "loading") {
      s.ledgeEl = null;
      s.vy = -120;
      s.pendingAnim = "fall";
    }
  }, [stage, loadStep, enabled]);

  // Queue external reactions (cycles 3 distinct bs expressions on Bongkar/Skip, celebrate on Verdict/VIP)
  useEffect(() => {
    if (!reaction || !enabled) return;
    const s = simRef.current;
    if (s.dragging || s.stage === "loading") return;
    s.lastUserActivity = performance.now();

    if (reaction.tag === "bs_alert") {
      const idx = Number.isFinite(s.bsVariantIndex) ? s.bsVariantIndex : 0;
      const variant = BS_VARIANTS[idx % BS_VARIANTS.length] ?? BS_VARIANTS[0];
      s.bsVariantIndex = idx + 1;
      s.reactionRemaining = variant.durationSec;
      s.pendingAnim = variant.tag;
      const bubbleText =
        s.bsVariantIndex % 2 === 1 && reaction.bubble
          ? reaction.bubble
          : variant.defaultBubble;
      s.pendingBubble = { text: bubbleText, ms: 2800 };
    } else {
      s.reactionRemaining = 1.8;
      s.pendingAnim = reaction.tag;
      if (reaction.bubble) {
        s.pendingBubble = { text: reaction.bubble, ms: 2800 };
      }
    }
  }, [reaction, enabled]);

  // Responsive sprite scale: exact 1x (64px) on mobile, exact 1.5x (96px) on desktop
  // so every 64px frame boundary lands on an exact integer pixel (zero row bleed!)
  useEffect(() => {
    function updateSize() {
      const next = window.innerWidth < 640 ? 64 : 96;
      simRef.current.renderSize = next;
      setRenderSize(next);
    }
    updateSize();
    window.addEventListener("resize", updateSize);
    return () => window.removeEventListener("resize", updateSize);
  }, []);

  // Global failsafe: NEVER let Otti get stuck dangling if mouse is released outside element or window loses focus
  useEffect(() => {
    if (!enabled) return;

    function forceReleaseDrag() {
      const s = simRef.current;
      if (!s.dragging && s.pointerId === -1) return;
      const wasDragging = s.dragging;
      s.dragging = false;
      s.pointerId = -1;
      if (wasDragging) {
        s.vy = 0;
        s.vx = Math.max(-180, Math.min(180, s.vx));
        s.pendingAnim = "fall";
        setBubble(null);
      }
    }

    window.addEventListener("pointerup", forceReleaseDrag);
    window.addEventListener("pointercancel", forceReleaseDrag);
    window.addEventListener("mouseup", forceReleaseDrag);
    window.addEventListener("blur", forceReleaseDrag);
    return () => {
      window.removeEventListener("pointerup", forceReleaseDrag);
      window.removeEventListener("pointercancel", forceReleaseDrag);
      window.removeEventListener("mouseup", forceReleaseDrag);
      window.removeEventListener("blur", forceReleaseDrag);
    };
  }, [enabled]);

  // Track user activity to wake Otti from sit_snooze
  useEffect(() => {
    if (!enabled) return;
    simRef.current.lastUserActivity = performance.now();

    function markActive() {
      const s = simRef.current;
      s.lastUserActivity = performance.now();
      if (s.anim === "sit_snooze") {
        s.anim = "idle";
        s.stateTimer = 1.8;
        setAnim("idle");
        setFrameIdx(0);
      }
    }

    window.addEventListener("scroll", markActive, { passive: true });
    window.addEventListener("keydown", markActive, { passive: true });
    window.addEventListener("pointerdown", markActive, { passive: true });
    return () => {
      window.removeEventListener("scroll", markActive);
      window.removeEventListener("keydown", markActive);
      window.removeEventListener("pointerdown", markActive);
    };
  }, [enabled]);

  // Sprite frame ticker driven by current animation's frame durations
  useEffect(() => {
    if (!enabled) return;
    const frames = FRAMES_BY_TAG[anim] ?? FRAMES_BY_TAG.idle;
    const current = frames[frameIdx % frames.length] ?? frames[0];
    const timer = window.setTimeout(() => {
      setFrameIdx((prev) => (prev + 1) % frames.length);
    }, current.duration);
    return () => window.clearTimeout(timer);
  }, [anim, frameIdx, enabled]);

  // Main 60fps physics + patrol + DOM-ledge attachment loop
  useEffect(() => {
    if (!enabled) return;

    const s = simRef.current;
    s.lastUserActivity = performance.now();

    // Initial spawn onto the first visible Pop-Bento card ledge
    const initTimer = window.setTimeout(() => {
      const ledges = getVisibleLedges();
      if (ledges.length > 0) {
        const first = ledges[0];
        s.ledgeEl = first.el;
        s.ledgeOffsetX = Math.min(
          first.rect.width - 54,
          Math.max(48, first.rect.width * 0.78)
        );
        s.x = first.rect.left + s.ledgeOffsetX;
        s.y = first.rect.top;
      } else {
        s.ledgeEl = null;
        s.x = Math.min(window.innerWidth - 60, 140);
        s.y = window.innerHeight - 6;
      }
      setPos({ x: s.x, y: s.y });
      setReady(true);
    }, 120);

    let rafId = 0;
    let lastTs = performance.now();

    function switchAnim(next: OttiAnimTag) {
      if (s.anim !== next) {
        s.anim = next;
        setAnim(next);
        setFrameIdx(0);
      }
    }

    function step(now: number) {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      if (s.pendingAnim) {
        const nextA = s.pendingAnim;
        s.pendingAnim = null;
        switchAnim(nextA);
      }
      if (s.pendingBubble) {
        const b = s.pendingBubble;
        s.pendingBubble = null;
        showBubble(b.text, b.ms);
      }

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const halfW = s.renderSize * 0.36;

      // 1. DRAGGING STATE
      if (s.dragging) {
        s.grabElapsed += dt;
        if (s.anim === "grab_start" && s.grabElapsed >= 0.13) {
          switchAnim("dragged");
        }
        setPos({ x: s.x, y: s.y });
        rafId = window.requestAnimationFrame(step);
        return;
      }

      // 2. FALLING / GRAVITY PHYSICS
      if (s.anim === "fall") {
        const prevY = s.y;
        s.vy = Math.min(1150, s.vy + 1650 * dt);
        s.x = Math.max(halfW + 6, Math.min(vw - halfW - 6, s.x + s.vx * dt));
        s.vx *= 0.96;
        s.y += s.vy * dt;

        // Check collision with any visible [data-otti-ledge] below Otti
        let landed = false;
        if (s.vy > 0) {
          const ledges = getVisibleLedges();
          for (const { el, rect } of ledges) {
            const withinX =
              s.x >= rect.left + 16 && s.x <= rect.right - 16;
            const crossedTop = prevY <= rect.top + 14 && s.y >= rect.top;
            if (withinX && crossedTop) {
              s.ledgeEl = el;
              s.ledgeOffsetX = Math.max(
                22,
                Math.min(rect.width - 22, s.x - rect.left)
              );
              s.x = rect.left + s.ledgeOffsetX;
              s.y = rect.top;
              s.vy = 0;
              s.vx = 0;
              s.stateTimer = 0.28;
              switchAnim("land");
              landed = true;
              break;
            }
          }
        }

        // Fallback: viewport floor
        if (!landed && s.y >= vh - 4) {
          s.ledgeEl = null;
          s.y = vh - 4;
          s.vy = 0;
          s.vx = 0;
          s.stateTimer = 0.28;
          switchAnim("land");
        }

        setPos({ x: s.x, y: s.y });
        rafId = window.requestAnimationFrame(step);
        return;
      }

      // 3. KEEP TRACK OF ANCHORED LEDGE (sticks smoothly during scroll!)
      let minX = halfW + 10;
      let maxX = vw - halfW - 10;

      if (s.ledgeEl) {
        if (!document.body.contains(s.ledgeEl)) {
          s.ledgeEl = null;
          switchAnim("fall");
          s.vy = 0;
          rafId = window.requestAnimationFrame(step);
          return;
        }
        const rect = s.ledgeEl.getBoundingClientRect();
        // If anchored card scrolled off-screen, drop to another visible ledge
        if (rect.top < 54 || rect.top > vh - 12 || rect.width < 100) {
          s.ledgeEl = null;
          const visible = getVisibleLedges();
          if (visible.length > 0) {
            const pick = visible[0];
            s.ledgeEl = pick.el;
            s.ledgeOffsetX = Math.min(
              pick.rect.width - 36,
              Math.max(36, pick.rect.width * 0.72)
            );
            s.x = pick.rect.left + s.ledgeOffsetX;
            s.y = Math.max(76, pick.rect.top - 48);
            s.vy = 0;
            switchAnim("fall");
          } else {
            s.y = vh - 4;
          }
          setPos({ x: s.x, y: s.y });
          rafId = window.requestAnimationFrame(step);
          return;
        }
        minX = rect.left + 26;
        maxX = rect.right - 26;
        s.ledgeOffsetX = Math.max(
          26,
          Math.min(rect.width - 26, s.ledgeOffsetX)
        );
        s.x = rect.left + s.ledgeOffsetX;
        s.y = rect.top;
      } else {
        // Standing on viewport floor — check if a ledge is right here or stay on floor
        s.y = vh - 4;
      }

      // 4. LANDING RECOVERY
      if (s.anim === "land") {
        s.stateTimer -= dt;
        if (s.stateTimer <= 0) {
          const next = s.stage === "loading" ? "search_walk" : "idle";
          s.stateTimer = 2.0 + Math.random() * 2.2;
          switchAnim(next);
        }
        setPos({ x: s.x, y: s.y });
        rafId = window.requestAnimationFrame(step);
        return;
      }

      // 5. TIMED REACTIONS (bs_alert / bs_sus / bs_shock / celebrate)
      if (
        s.anim === "bs_alert" ||
        s.anim === "bs_sus" ||
        s.anim === "bs_shock" ||
        s.anim === "celebrate"
      ) {
        s.reactionRemaining -= dt;
        if (s.reactionRemaining <= 0) {
          s.stateTimer = 2.0 + Math.random() * 2.0;
          switchAnim("idle");
        }
        setPos({ x: s.x, y: s.y });
        rafId = window.requestAnimationFrame(step);
        return;
      }

      // 6. LOADING / SEARCHING LIVING DETECTIVE LOOP (prowl -> pause & inspect -> turn -> prowl)
      if (s.stage === "loading") {
        if (s.anim !== "search_walk" && s.anim !== "search_inspect") {
          s.stateTimer = 1.6;
          switchAnim("search_walk");
        }

        if (s.anim === "search_walk") {
          const speed = 54;
          const dir = s.facing === "right" ? 1 : -1;
          const nextX = s.x + dir * speed * dt;
          let hitEdge = false;
          if (nextX <= minX) {
            s.x = minX;
            s.facing = "right";
            setFacing("right");
            hitEdge = true;
          } else if (nextX >= maxX) {
            s.x = maxX;
            s.facing = "left";
            setFacing("left");
            hitEdge = true;
          } else {
            s.x = nextX;
          }
          if (s.ledgeEl) {
            s.ledgeOffsetX = s.x - s.ledgeEl.getBoundingClientRect().left;
          }

          s.stateTimer -= dt;
          if (hitEdge || s.stateTimer <= 0) {
            // Exact full 4-frame search_inspect storyboard (260+280+260+340 = 1140ms)
            s.stateTimer = 1.16;
            switchAnim("search_inspect");
            const sIdx = Number.isFinite(s.searchIndex) ? s.searchIndex : 0;
            const line = SEARCH_LINES[sIdx % SEARCH_LINES.length];
            s.searchIndex = sIdx + 1;
            showBubble(line, 1500);
          }
        } else if (s.anim === "search_inspect") {
          s.stateTimer -= dt;
          if (s.stateTimer <= 0) {
            // Turn naturally if near an edge, or occasionally flip for lively sleuthing
            if (s.x - minX < 50) {
              s.facing = "right";
            } else if (maxX - s.x < 50) {
              s.facing = "left";
            } else if (Math.random() < 0.45) {
              s.facing = s.facing === "right" ? "left" : "right";
            }
            setFacing(s.facing);
            // 2-3 full 8-frame search_walk cycles (8 * 100ms = 800ms/cycle)
            s.stateTimer = 1.6 + Math.random() * 0.8;
            switchAnim("search_walk");
          }
        }

        setPos({ x: s.x, y: s.y });
        rafId = window.requestAnimationFrame(step);
        return;
      }

      // 7. NORMAL AUTONOMOUS PATROL (idle <-> walk <-> sit_snooze)
      const idleSeconds = (now - s.lastUserActivity) / 1000;
      if (idleSeconds > 26 && s.anim === "idle") {
        switchAnim("sit_snooze");
        setPos({ x: s.x, y: s.y });
        rafId = window.requestAnimationFrame(step);
        return;
      }

      if (s.anim === "walk") {
        const speed = 52;
        const dir = s.facing === "right" ? 1 : -1;
        const nextX = s.x + dir * speed * dt;
        if (nextX <= minX) {
          s.x = minX;
          s.facing = "right";
          setFacing("right");
          s.stateTimer = 1.6 + Math.random() * 2.0;
          switchAnim("idle");
        } else if (nextX >= maxX) {
          s.x = maxX;
          s.facing = "left";
          setFacing("left");
          s.stateTimer = 1.6 + Math.random() * 2.0;
          switchAnim("idle");
        } else {
          s.x = nextX;
          s.stateTimer -= dt;
          if (s.stateTimer <= 0) {
            s.stateTimer = 2.0 + Math.random() * 2.8;
            switchAnim("idle");
          }
        }
        if (s.ledgeEl) {
          s.ledgeOffsetX = s.x - s.ledgeEl.getBoundingClientRect().left;
        }
      } else if (s.anim === "idle") {
        s.stateTimer -= dt;
        if (s.stateTimer <= 0) {
          // Pick a direction (prefer away from close edges)
          if (s.x - minX < 40) {
            s.facing = "right";
          } else if (maxX - s.x < 40) {
            s.facing = "left";
          } else {
            s.facing = Math.random() < 0.5 ? "right" : "left";
          }
          setFacing(s.facing);
          s.stateTimer = 2.2 + Math.random() * 2.8;
          switchAnim("walk");
        }
      }

      setPos({ x: s.x, y: s.y });
      rafId = window.requestAnimationFrame(step);
    }

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.clearTimeout(initTimer);
      window.cancelAnimationFrame(rafId);
    };
  }, [enabled]);

  // Pointer handlers for Drag-and-Hold + Quick Poke
  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    const s = simRef.current;
    s.pointerId = e.pointerId;
    s.downClientX = e.clientX;
    s.downClientY = e.clientY;
    s.dragMoved = false;
    s.lastUserActivity = performance.now();
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const s = simRef.current;
    if (s.pointerId !== e.pointerId) return;

    // Failsafe: if mouse button is already released, drop Otti immediately!
    if (e.pointerType === "mouse" && e.buttons === 0) {
      handlePointerUp(e);
      return;
    }

    const dx = e.clientX - s.downClientX;
    const dy = e.clientY - s.downClientY;

    if (!s.dragMoved && Math.hypot(dx, dy) >= 6) {
      s.dragMoved = true;
      s.dragging = true;
      s.ledgeEl = null;
      s.grabElapsed = 0;
      s.anim = "grab_start";
      setAnim("grab_start");
      setFrameIdx(0);
      const dIdx = Number.isFinite(s.dragIndex) ? s.dragIndex : 0;
      const line = DRAG_LINES[dIdx % DRAG_LINES.length];
      s.dragIndex = dIdx + 1;
      showBubble(line, 2200);
    }

    if (s.dragging) {
      // Hold Otti gently by his scruff right below the cursor
      s.vx = (e.clientX - s.x) * 6;
      s.x = e.clientX;
      s.y = e.clientY + s.renderSize * 0.62;
      if (Math.abs(dx) > 4) {
        const nextFace = dx >= 0 ? "right" : "left";
        if (s.facing !== nextFace) {
          s.facing = nextFace;
          setFacing(nextFace);
        }
      }
      setPos({ x: s.x, y: s.y });
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const s = simRef.current;
    if (s.pointerId !== e.pointerId) return;
    s.pointerId = -1;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }

    if (s.dragging) {
      s.dragging = false;
      s.vy = 0;
      s.vx = Math.max(-180, Math.min(180, s.vx));
      s.anim = "fall";
      setAnim("fall");
      setFrameIdx(0);
      setBubble(null);
    } else if (!s.dragMoved && s.stage !== "loading") {
      // Quick poke / tap! Rotates through distinct expressions so Otti feels alive
      const pIdx = Number.isFinite(s.pokeIndex) ? s.pokeIndex : 0;
      const line = POKE_LINES[pIdx % POKE_LINES.length];
      const pokeCycle: Array<{ tag: OttiAnimTag; dur: number }> = [
        { tag: "bs_sus", dur: 1.24 },
        { tag: "celebrate", dur: 1.2 },
        { tag: "bs_shock", dur: 1.34 },
        { tag: "bs_alert", dur: 0.92 },
      ];
      const pick = pokeCycle[pIdx % pokeCycle.length] ?? pokeCycle[0];
      s.pokeIndex = pIdx + 1;
      s.anim = pick.tag;
      s.reactionRemaining = pick.dur;
      setAnim(pick.tag);
      setFrameIdx(0);
      showBubble(line, 2300);
    }
  }

  if (!enabled || !ready) return null;

  const frames = FRAMES_BY_TAG[anim] ?? FRAMES_BY_TAG.idle;
  const activeFrame = frames[frameIdx % frames.length] ?? frames[0];
  const scale = renderSize / FRAME_SIZE;
  const bgPosX = -(activeFrame.x * scale);
  const bgPosY = -(activeFrame.y * scale);
  const bgSizeW = SHEET_W * scale;
  const bgSizeH = SHEET_H * scale;

  const leftPx = Math.round(pos.x - renderSize / 2);
  const topPx = Math.round(pos.y - renderSize * FOOT_Y_RATIO);
  // The percentages are the bubble's own width: centred on Otti, but never past the edges
  const bubbleShift = `clamp(${8 - pos.x}px, -50%, calc(100vw - ${Math.round(pos.x) + 20}px - 100%))`;
  const isBubbleBelow = topPx < 60;
  const isAirborne =
    anim === "grab_start" || anim === "dragged" || anim === "fall";

  return (
    <div
      className="fixed inset-0 z-40 pointer-events-none overflow-hidden"
      aria-hidden="false"
    >
      <div
        role="button"
        tabIndex={0}
        aria-label="Otti si berang-berang — klik atau tarik untuk memindahkan"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            const s = simRef.current;
            s.anim = "celebrate";
            s.reactionRemaining = 1.4;
            setAnim("celebrate");
            setFrameIdx(0);
            showBubble(POKE_LINES[0], 2200);
          }
        }}
        style={{
          transform: `translate3d(${leftPx}px, ${topPx}px, 0)`,
          width: renderSize,
          height: renderSize,
          touchAction: "none",
        }}
        className={`pointer-events-auto absolute top-0 left-0 select-none ${
          isAirborne ? "cursor-grabbing" : "cursor-grab"
        }`}
      >
        {/* Cheeky Otti Speech Bubble */}
        {bubble && (
          <div
            style={{ translate: bubbleShift }}
            className={`pointer-events-none absolute left-1/2 ${
              isBubbleBelow ? "top-full mt-1.5" : "bottom-full mb-1.5"
            } w-max max-w-[240px] sm:max-w-[290px] text-center leading-snug rounded-[14px] bg-white border-[1.5px] border-[#141B29] shadow-[0_2px_0_#141B29] px-3 py-1 text-[11.5px] font-extrabold text-[#141B29] fade-in`}
          >
            {bubble}
          </div>
        )}

        {/* Crisp 64x64 Pixel Sprite Frame */}
        <div
          className="w-full h-full pixelated"
          style={{
            backgroundImage: `url('${SHEET_URL}')`,
            backgroundRepeat: "no-repeat",
            backgroundSize: `${Math.round(bgSizeW)}px ${Math.round(bgSizeH)}px`,
            backgroundPosition: `${Math.round(bgPosX)}px ${Math.round(bgPosY)}px`,
            transform: facing === "left" ? "scaleX(-1)" : undefined,
            filter: isAirborne
              ? "drop-shadow(0 6px 4px rgba(20, 27, 41, 0.24))"
              : undefined,
          }}
        />
      </div>
    </div>
  );
}
