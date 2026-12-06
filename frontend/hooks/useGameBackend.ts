"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { LogEntry } from "@/components/ActivityLog";
import { VipCustomer } from "@/components/VipPanel";
import { GameResult } from "@/components/GameOverModal";
import { StoreEvent } from "@/components/Store";

export interface BackendItem {
  id: string;
  kind: "coin" | "bomb" | "star";
  x: number;
  y?: number;
  spawnedAt: number;
  expiresAt: number;
}

interface BackendState {
  day: number;
  phase: "idle" | "day" | "night" | "ended";
  endReason: "completed" | "quit" | "bankrupt" | null;
  now: number;
  endsAt: number | null;
  gold: number;
  item: BackendItem | null;
  items: BackendItem[];
  itemGoldCollected: number;
  primeThreshold: number;
  primeActive: boolean;
  summary: {
    itemsCollected: number;
    bombsHit: number;
    customers: number;
    vipTotal: number;
    vipByType: number[];
    thefts: {
      successful: number;
      blocked: number;
    };
  };
  security: {
    stars: number;
    durationMs: number;
    endsAt: number | null;
    used: boolean;
    active: boolean;
  };
  dayDurationMs: number;
  netpieConnected: boolean;
  joystick: {
    x: number;
    y: number;
    pressed: boolean;
  } | null;
}

const BASE_VIPS: VipCustomer[] = [
  {
    id: "pam",
    name: "Pam",
    isActive: false,
    bonus: 30,
    inactiveImg: "/images/pam1.png",
    activeImg: "/images/pam2.png",
  },
  {
    id: "ink",
    name: "Ink",
    isActive: false,
    bonus: 30,
    inactiveImg: "/images/ink1.png",
    activeImg: "/images/ink2.png",
  },
  {
    id: "guitar",
    name: "Guitar",
    isActive: false,
    bonus: 30,
    inactiveImg: "/images/guitar1.png",
    activeImg: "/images/guitar2.png",
  },
];

// --- JOYSTICK TUNING ---
const CURSOR_SPEED = 55;
const DEADZONE = 350;
const INVERT_X = false;
const INVERT_Y = false;

function normalizeAxis(raw: number, center: number, invert: boolean): number {
  const diff = raw - center;
  if (Math.abs(diff) < DEADZONE) return 0;

  const maxSpan = diff > 0 ? Math.max(1, 4095 - center) : Math.max(1, center);
  const magnitude = Math.min(
    1,
    (Math.abs(diff) - DEADZONE) / Math.max(1, maxSpan - DEADZONE)
  );
  return Math.sign(diff) * Math.pow(magnitude, 1.5) * (invert ? -1 : 1);
}

export function useGameBackend(autoStart = true) {
  const [state, setState] = useState<BackendState | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [activeVipIndex, setActiveVipIndex] = useState<number | null>(null);
  const [clockText, setClockText] = useState("--:--:--");

  const prevSummaryRef = useRef<BackendState["summary"] | null>(null);
  const vipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [storeShake, setStoreShake] = useState<"customer" | "thief" | "blocked" | null>(null);
  const storeShakeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerStoreShake = useCallback((kind: "customer" | "thief" | "blocked") => {
    if (storeShakeTimerRef.current) clearTimeout(storeShakeTimerRef.current);
    setStoreShake(null);
    requestAnimationFrame(() => {
      setStoreShake(kind);
      storeShakeTimerRef.current = setTimeout(() => setStoreShake(null), 500);
    });
  }, []);

  // Zero-re-render cursor refs
  const cursorRef = useRef<HTMLDivElement | null>(null);
  const cursorPosRef = useRef({ x: 50, y: 50 });
  const targetVelocityRef = useRef({ vx: 0, vy: 0 });
  const smoothVelocityRef = useRef({ vx: 0, vy: 0 });
  const centerRef = useRef<{ x: number; y: number } | null>(null);
  const prevPressedRef = useRef(false);

  const addLog = useCallback((message: string, type: LogEntry["type"] = "info") => {
    const now = new Date();
    const time = `${now.getHours().toString().padStart(2, "0")}:${now
      .getMinutes()
      .toString()
      .padStart(2, "0")}:${now.getSeconds().toString().padStart(2, "0")}`;

    setLogs((prev) => [
      ...prev.slice(-10),
      {
        id: `${Date.now()}-${Math.random()}`,
        time,
        message,
        type,
        createdAt: Date.now(),
      },
    ]);
  }, []);

  // --- API ACTIONS ---
  const replayGame = useCallback(async () => {
    prevSummaryRef.current = null;
    setLogs([]);
    setActiveVipIndex(null);
    await fetch("/api/day/replay", { method: "POST" });
  }, []);

  const quitGame = useCallback(async () => {
    await fetch("/api/game/quit", { method: "POST" });
  }, []);

  const collectDayItem = useCallback(async (itemId: string) => {
    await fetch(`/api/day/items/${itemId}/collect`, { method: "POST" });
  }, []);

  const collectNightStar = useCallback(async (starId: string) => {
    await fetch(`/api/night/stars/${starId}/collect`, { method: "POST" });
  }, []);

  const activateSecurity = useCallback(async () => {
    await fetch("/api/night/security", { method: "POST" });
  }, []);

  const triggerCursorClick = useCallback(() => {
    const rect = cursorRef.current?.getBoundingClientRect();
    const cx = rect
      ? rect.left + rect.width / 2
      : (cursorPosRef.current.x / 100) * window.innerWidth;
    const cy = rect
      ? rect.top + rect.height / 2
      : (cursorPosRef.current.y / 100) * window.innerHeight;

    // Sample center + 10px radius so any overlap with the 24px cursor counts
    const offsets = [
      [0, 0],
      [0, -10],
      [0, 10],
      [-10, 0],
      [10, 0],
    ];

    for (const [dx, dy] of offsets) {
      const el = document.elementFromPoint(cx + dx, cy + dy);
      const clickable = el?.closest<HTMLElement>("button, a, [role='button']");
      if (
        clickable &&
        !(clickable instanceof HTMLButtonElement && clickable.disabled)
      ) {
        clickable.click();
        return;
      }
    }
  }, []);

  // --- SMOOTH JOYSTICK CURSOR LOOP ---
  useEffect(() => {
    let frameId: number;
    let lastTime = performance.now();

    const applyTransform = () => {
      if (!cursorRef.current) return;
      const { x, y } = cursorPosRef.current;
      cursorRef.current.style.transform = `translate3d(${x}vw, ${y}vh, 0) translate(-50%, -50%)`;
    };

    applyTransform();

    const step = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const target = targetVelocityRef.current;
      const smooth = smoothVelocityRef.current;
      const blend = Math.min(1, dt * 16);

      smooth.vx += (target.vx - smooth.vx) * blend;
      smooth.vy += (target.vy - smooth.vy) * blend;

      if (Math.abs(smooth.vx) > 0.002 || Math.abs(smooth.vy) > 0.002) {
        const pos = cursorPosRef.current;
        pos.x = Math.min(98, Math.max(2, pos.x + smooth.vx * CURSOR_SPEED * dt));
        pos.y = Math.min(98, Math.max(2, pos.y + smooth.vy * CURSOR_SPEED * dt));
        applyTransform();
      }

      frameId = requestAnimationFrame(step);
    };

    frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, []);

  // --- BACKEND POLLING LOOP (50ms, non-overlapping) ---
  useEffect(() => {
    let active = true;
    let inFlight = false;
    let isFirstPoll = true;

    const pollState = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const res = await fetch("/api/state", { cache: "no-store" });
        if (!res.ok) return;
        const data: BackendState = await res.json();
        if (!active) return;

        if (autoStart && isFirstPoll) {
          isFirstPoll = false;
          if (data.phase === "idle") {
            await fetch("/api/day/start", { method: "POST" });
            return;
          }
          if (data.phase === "ended") {
            prevSummaryRef.current = null;
            setLogs([]);
            setActiveVipIndex(null);
            await fetch("/api/day/replay", { method: "POST" });
            return;
          }
        }
        isFirstPoll = false;

        // Auto-calibrate joystick center on first neutral reading
        if (data.joystick) {
          const { x, y, pressed } = data.joystick;
          if (!centerRef.current && x > 1400 && x < 2800 && y > 1400 && y < 2800) {
            centerRef.current = { x, y };
          }
          const center = centerRef.current ?? { x: 2048, y: 2048 };
          targetVelocityRef.current = {
            vx: normalizeAxis(x, center.x, INVERT_X),
            vy: normalizeAxis(y, center.y, INVERT_Y),
          };

          const isPressed = Boolean(pressed);
          if (isPressed && !prevPressedRef.current) {
            triggerCursorClick();
          }
          prevPressedRef.current = isPressed;
        } else {
          targetVelocityRef.current = { vx: 0, vy: 0 };
          prevPressedRef.current = false;
        }

        const d = new Date(data.now);
        setClockText(
          `${d.getHours().toString().padStart(2, "0")}:${d
            .getMinutes()
            .toString()
            .padStart(2, "0")}:${d.getSeconds().toString().padStart(2, "0")}`
        );

        const prev = prevSummaryRef.current;
        if (prev && data.phase !== "idle") {
          if (data.summary.customers > prev.customers) {
            addLog("Customer Enter (+10g)", "gain");
            triggerStoreShake("customer");
          }
          if (data.summary.vipTotal > prev.vipTotal) {
            const vipIdx = data.summary.vipByType.findIndex(
              (count, idx) => count > (prev.vipByType[idx] ?? 0)
            );
            const resolvedIdx = vipIdx >= 0 ? vipIdx : 0;
            setActiveVipIndex(resolvedIdx);
            addLog(`VIP ${BASE_VIPS[resolvedIdx].name} Visited (+30g)`, "gain");
            triggerStoreShake("customer");
            if (vipTimerRef.current) clearTimeout(vipTimerRef.current);
            vipTimerRef.current = setTimeout(() => setActiveVipIndex(null), 2500);
          }
          if (data.summary.itemsCollected > prev.itemsCollected) {
            addLog("Collected Item (+5 Prime)", "info");
          }
          if (data.summary.bombsHit > prev.bombsHit) {
            addLog("Hit Bomb! (-10 Prime)", "loss");
          }
          if (data.summary.thefts.successful > prev.thefts.successful) {
            addLog("Thief Stole Gold! (-30g)", "loss");
            triggerStoreShake("thief");
          }
          if (data.summary.thefts.blocked > prev.thefts.blocked) {
            addLog("Security Blocked Thief!", "info");
          }
        }

        prevSummaryRef.current = data.summary;
        setState(data);
      } catch {
        // Ignore transient network errors
      } finally {
        inFlight = false;
      }
    };

    pollState();
    const timer = setInterval(pollState, 50);
    return () => {
      active = false;
      clearInterval(timer);
      if (vipTimerRef.current) clearTimeout(vipTimerRef.current);
      if (storeShakeTimerRef.current) clearTimeout(storeShakeTimerRef.current);
    };
  }, [autoStart, addLog, triggerCursorClick, triggerStoreShake]);

  // --- DERIVED UI VALUES ---
  const day = state?.day ?? 1;
  const isNight = state?.phase === "night";
  const gold = state?.gold ?? 0;

  const gameResult: GameResult =
    state?.phase === "ended"
      ? state.endReason === "completed"
        ? "WIN"
        : "LOSE"
      : null;

  const duration = state?.dayDurationMs ?? 90000;
  const remainingMs =
    state?.endsAt && state?.now ? Math.max(0, state.endsAt - state.now) : duration;
  const progress = Math.min(1, Math.max(0, (duration - remainingMs) / duration));

  const celestialPos = {
    left: `${8 + progress * 84}%`,
    top: `${34 - 4 * progress * (1 - progress) * 24}%`,
  };

  const vips: VipCustomer[] = BASE_VIPS.map((vip, idx) => ({
    ...vip,
    isActive: activeVipIndex === idx,
  }));

  return {
    day,
    isNight,
    gold,
    logs,
    vips,
    clockText,
    gameResult,
    celestialPos,
    cursorRef,
    netpieConnected: state?.netpieConnected ?? false,
    primeActive: state?.primeActive ?? false,
    primeProgress: state
      ? Math.min(100, Math.max(0, (state.itemGoldCollected / state.primeThreshold) * 100))
      : 0,
    security: {
      ...(state?.security ?? {
        stars: 0,
        durationMs: 15000,
        endsAt: null,
        used: false,
        active: false,
      }),
      remainingMs:
        state?.security.active && state.security.endsAt
          ? Math.max(0, state.security.endsAt - state.now)
          : 0,
    },
    activeItems: state?.items ?? (state?.item ? [state.item] : []),
    storeShake,
    replayGame,
    quitGame,
    collectDayItem,
    collectNightStar,
    activateSecurity,
  };
}