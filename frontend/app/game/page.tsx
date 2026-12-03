"use client";

import { useState, useEffect } from "react";
import { Sun, Moon } from "lucide-react";
import ActivityLog, { LogEntry } from "@/components/ActivityLog";
import VipPanel, { VipCustomer } from "@/components/VipPanel";
import GameOverModal, { GameResult } from "@/components/GameOverModal";

type Phase = "DAY" | "NIGHT";

const SHIFT_DURATION = 90; // 90 seconds per shift

const INITIAL_VIPS: VipCustomer[] = [
  {
    id: "pam",
    name: "Pam",
    isActive: false,
    bonus: 50,
    inactiveImg: "/images/pam1.png",
    activeImg: "/images/pam2.png",
  },
  {
    id: "ink",
    name: "Ink",
    isActive: false,
    bonus: 50,
    inactiveImg: "/images/ink1.png",
    activeImg: "/images/ink2.png",
  },
  {
    id: "guitar",
    name: "Guitar",
    isActive: false,
    bonus: 50,
    inactiveImg: "/images/guitar1.png",
    activeImg: "/images/guitar2.png",
  },
];

export default function GamePage() {
  const [day, setDay] = useState(1);
  const [phase, setPhase] = useState<Phase>("DAY");
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [secondsLeft, setSecondsLeft] = useState(SHIFT_DURATION);

  // DS1302 RTC Module Time (Format: "HH:MM")
  const [ds1302Time, setDs1302Time] = useState<string>("--:--");

  const [gold, setGold] = useState(0);
  const [vips, setVips] = useState<VipCustomer[]>(INITIAL_VIPS);

  const [gameResult, setGameResult] = useState<GameResult>(null);
  const isGameOver = gameResult !== null;

  const isNight = phase === "NIGHT";

  const handleRestart = () => {
    setDay(1);
    setPhase("DAY");
    setSecondsLeft(SHIFT_DURATION);
    setGold(0);
    setLogs([]);
    setVips(INITIAL_VIPS);
    setGameResult(null);
  };

  // --- DS1302 CLOCK SYNC (Replace/Feed with WebSocket or MQTT from NodeMCU) ---
  useEffect(() => {
    // Fallback local clock until your NodeMCU sends DS1302 packets
    const updateFallbackClock = () => {
      const now = new Date();
      const hh = now.getHours().toString().padStart(2, "0");
      const mm = now.getMinutes().toString().padStart(2, "0");
      setDs1302Time(`${hh}:${mm}`);
    };

    updateFallbackClock();
    const clockInterval = setInterval(updateFallbackClock, 1000);
    return () => clearInterval(clockInterval);
  }, []);

  // Call this whenever an IoT sensor or game event fires (uses DS1302 time!)
  const addLog = (message: string, type: LogEntry["type"] = "info") => {
    const newEntry: LogEntry = {
      id: `${Date.now()}-${Math.random()}`,
      time: ds1302Time,
      message,
      type,
      createdAt: Date.now(),
    };
    setLogs((prev) => [...prev.slice(-10), newEntry]);
  };

  // --- VIP TRIGGER ---
  const triggerVipVisit = (vipId?: string) => {
    const target = vipId
      ? vips.find((v) => v.id === vipId)
      : vips[Math.floor(Math.random() * vips.length)];

    if (!target) return;

    setVips((prev) =>
      prev.map((v) => (v.id === target.id ? { ...v, isActive: true } : v))
    );
    setGold((g) => g + target.bonus);
    addLog(`VIP ${target.name} Visited (+${target.bonus}g)`, "gain");

    setTimeout(() => {
      setVips((prev) =>
        prev.map((v) => (v.id === target.id ? { ...v, isActive: false } : v))
      );
    }, 2000);
  };

  // --- TEMPORARY DEBUG HELPERS ---
  const simulateCustomer = () => {
    setGold((g) => g + 10);
    addLog("Customer Enter (+10g)", "gain");
  };

  const simulateThief = () => {
    setGold((g) => g - 50);
    addLog("Thief Enter (-50g)", "loss");
  };

  const toggleDayNight = () => {
    const nextPhase = phase === "DAY" ? "NIGHT" : "DAY";
    setPhase(nextPhase);
    setSecondsLeft(SHIFT_DURATION);
    addLog(`Switched to ${nextPhase === "NIGHT" ? "Night" : "Day"} Shift`, "info");
  };

  // 1. Master 90-Second Day/Night Loop
  useEffect(() => {
    if (isGameOver) return;

    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev > 1) return prev - 1;

        if (phase === "DAY") {
          setPhase("NIGHT");
        } else {
          if (day >= 7) {
            setGameResult("WIN");
            return 0;
          }
          setDay((d) => d + 1);
          setPhase("DAY");
        }
        return SHIFT_DURATION;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [phase, day, isGameOver]);

  // Separate VIP random timer (Day shift only)
  useEffect(() => {
    if (phase !== "DAY" || isGameOver) return;

    const vipTimer = setInterval(() => {
      triggerVipVisit();
    }, 18000);

    return () => clearInterval(vipTimer);
  }, [phase, isGameOver]);

  // 2. Check Rule #2: "If your gold is negative, you die."
  useEffect(() => {
    if (gold < 0) {
      setGameResult("LOSE");
    }
  }, [gold]);

  // --- CURVED SKY ARC CALCULATION ---
  // progress goes from 0.0 (start of 90s) -> 1.0 (end of 90s)
  const progress = (SHIFT_DURATION - secondsLeft) / SHIFT_DURATION;
  const celestialLeftPercent = 8 + progress * 84; // Moves left (8%) -> right (92%)
  const arcHeight = 4 * progress * (1 - progress); // Parabolic curve: 0 -> 1 -> 0
  const celestialTopPercent = 34 - arcHeight * 24; // Rises from 34% up to 10%, then back down

  return (
    <main
      className={`relative w-screen h-screen overflow-hidden transition-colors duration-700 ${
        isNight ? "night" : ""
      }`}
      style={{
        background: "linear-gradient(180deg, var(--sky-top) 0%, var(--sky-bottom) 100%)",
      }}
    >
      {/* --- MOVING SUN / MOON ARC (90-Second Visual Timer) --- */}
      <div
        aria-hidden="true"
        style={{
          left: `${celestialLeftPercent}%`,
          top: `${celestialTopPercent}%`,
        }}
        className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none transition-all duration-1000 ease-linear z-10"
      >
        {!isNight ? (
          <div className="relative flex items-center justify-center">
            <div className="absolute w-16 h-16 rounded-full bg-yellow-200/50 blur-md" />
            <Sun className="w-11 h-11 text-amber-400 fill-amber-300 drop-shadow-md" />
          </div>
        ) : (
          <div className="relative flex items-center justify-center">
            <div className="absolute w-14 h-14 rounded-full bg-purple-200/30 blur-md" />
            <Moon className="w-10 h-10 text-yellow-100 fill-yellow-100 drop-shadow-md" />
          </div>
        )}
      </div>

      {/* --- TOP-LEFT: GOLD --- */}
      <div className="absolute top-6 left-8 text-lg font-bold z-20">
        <p>Gold : {gold}</p>
      </div>

      {/* Top-Right: Quit Button*/}
      <button
        type="button"
        onClick={() => setGameResult("LOSE")}
        className="fixed top-6 right-8 z-30 px-4 py-2 rounded-xl bg-card shadow-card text-sm font-bold text-red-500 hover:opacity-85 transition cursor-pointer"
      >
        Quit
      </button>

      {/* Win / Lose Popup */}
      <GameOverModal
        result={gameResult}
        gold={gold}
        day={day}
        onRestart={handleRestart}
      />

      {/* --- CENTER: CONVENIENCE STORE --- */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="text-center">
          <p className="text-sm opacity-75">
            {isNight ? "Store Lights: ON (Watch for Thieves!)" : "Store: OPEN"}
          </p>
        </div>
      </div>

      {/* --- BOTTOM-CENTER: DATE & DS1302 REAL-TIME CLOCK --- */}
      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-card shadow-card backdrop-blur-sm px-8 py-4 rounded-2xl text-center z-20">
        <h2 className="text-xl font-bold text-accent">
          Date {day} ({phase === "DAY" ? "Day" : "Night"})
        </h2>
        <p className="text-lg font-bold text-accent">
          Time {ds1302Time}
        </p>
      </div>

      {/* --- PHASE-SPECIFIC RIGHT PANEL --- */}
      {!isNight ? (
        <VipPanel vips={vips} onTriggerVip={(id) => triggerVipVisit(id)} />
      ) : (
        <aside className="fixed right-8 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-2">
          <div className="w-12 h-44 bg-card shadow-card rounded-xl p-1.5 flex items-end">
            <div className="w-full h-3/4 bg-accent rounded-lg transition-all" />
          </div>
          <span className="text-xs text-center">battery remaining</span>
        </aside>
      )}

      {/* --- TEMPORARY DEBUG TOOLBAR --- */}
      <div className="fixed top-6 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 bg-card shadow-card px-4 py-2 rounded-full text-xs">
        <button
          onClick={simulateCustomer}
          className="px-3 py-1 rounded-full bg-white/40 hover:bg-white/70 transition cursor-pointer"
        >
          + Customer
        </button>
        <button
          onClick={() => triggerVipVisit()}
          className="px-3 py-1 rounded-full bg-white/40 hover:bg-white/70 transition cursor-pointer"
        >
          + VIP
        </button>
        <button
          onClick={simulateThief}
          className="px-3 py-1 rounded-full bg-white/40 hover:bg-white/70 transition cursor-pointer"
        >
          + Thief
        </button>
        <span className="opacity-30">|</span>
        <button
          onClick={toggleDayNight}
          className="px-3 py-1 rounded-full bg-accent text-white font-bold hover:opacity-90 transition cursor-pointer"
        >
          Toggle {isNight ? "Day" : "Night"}
        </button>
      </div>

      <ActivityLog logs={logs} />
    </main>
  );
}