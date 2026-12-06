"use client";

import { Sun, Moon, ShieldCheck, Sparkles } from "lucide-react";
import ActivityLog from "@/components/ActivityLog";
import VipPanel from "@/components/VipPanel";
import GameOverModal from "@/components/GameOverModal";
import Item from "@/components/Item";
import Store from "@/components/Store";
import { useGameBackend } from "@/hooks/useGameBackend";

export default function GamePage() {
  const {
    day,
    isNight,
    gold,
    logs,
    vips,
    clockText,
    gameResult,
    celestialPos,
    cursorRef,
    netpieConnected,
    primeActive,
    primeProgress,
    security,
    activeItems,
    storeShake,
    replayGame,
    quitGame,
    collectDayItem,
    collectNightStar,
    activateSecurity,
  } = useGameBackend(true);

  return (
    <main
      className={`relative w-screen h-screen overflow-hidden transition-colors duration-700 ${
        isNight ? "night" : ""
      }`}
      style={{
        background:
          "linear-gradient(180deg, var(--sky-top) 0%, var(--sky-bottom) 100%)",
      }}
    >
      {/* Moving Sun / Moon Arc */}
      <div
        aria-hidden="true"
        style={celestialPos}
        className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none transition-all duration-200 ease-linear z-10"
      >
        {!isNight ? (
          <div className="relative flex items-center justify-center">
            <div className="absolute w-16 h-16 rounded-full bg-active/30 blur-md" />
            <Sun className="w-11 h-11 text-active fill-active/70 drop-shadow-md" />
          </div>
        ) : (
          <div className="relative flex items-center justify-center">
            <div className="absolute w-14 h-14 rounded-full bg-sky-text/20 blur-md" />
            <Moon className="w-10 h-10 text-sky-text fill-sky-text drop-shadow-md" />
          </div>
        )}
      </div>

      {/* Top-Left: Gold & Hardware Connection Badge */}
      <div className="absolute top-6 left-8 z-20 flex flex-col gap-1 text-sky-text transition-colors duration-500">
        <p className="text-lg font-bold">Gold : {gold}</p>
        <span className="text-xs font-medium opacity-90 flex items-center gap-1.5">
          <span
            className={`w-2 h-2 rounded-full ${
              netpieConnected ? "bg-online" : "bg-offline"
            }`}
          />
          {netpieConnected ? "NETPIE Connected" : "NETPIE Offline"}
        </span>
      </div>

      {/* Top-Center: Prime Time Bar (Day) or Security Status (Night) */}
      <div className="fixed top-6 left-1/2 -translate-x-1/2 z-20 bg-card shadow-card px-5 py-2.5 rounded-2xl text-center">
        {!isNight ? (
          <div className="flex items-center gap-3">
            <Sparkles className="w-4 h-4 text-active" />
            <span className="text-xs font-bold">
              {primeActive ? "PRIME TIME ACTIVE!" : "Prime Meter"}
            </span>
            <div className="w-28 h-2.5 bg-foreground/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-active transition-all duration-200"
                style={{ width: `${primeProgress}%` }}
              />
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={security.used || security.active}
            onClick={activateSecurity}
            className="flex items-center gap-2 text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 text-accent" />
            {security.active
              ? "Security Mode ON"
              : security.used
              ? "Security Used Tonight"
              : `Activate Security (${Math.round(security.durationMs / 1000)}s)`}
          </button>
        )}
      </div>

      {/* Floating Helper Hint Below Top-Center Bar */}
      {(!isNight || security.active) && (
        <p className="fixed top-[66px] left-1/2 -translate-x-1/2 z-20 text-xs font-medium text-sky-text opacity-90 whitespace-nowrap pointer-events-none transition-colors duration-500">
          {!isNight
            ? "Collect tickets to enter Prime Time!"
            : "Collect stars to extend Security Mode!"}
        </p>
      )}

      {/* Top-Right: Quit Button */}
      <button
        type="button"
        onClick={quitGame}
        className="fixed top-6 right-8 z-30 px-4 py-2 rounded-xl bg-card shadow-card text-sm font-bold text-offline hover:opacity-85 transition cursor-pointer"
      >
        Quit
      </button>

      {/* Center: Convenience Store Artwork + Security Signs */}
      <Store
        isNight={isNight}
        securityActive={security.active}
        storeEvent={storeShake}
      />

      {/* Spawned Coin / Bomb (Day) or Fading Star (Night) */}
      {activeItems.map((item) => (
        <Item
          key={item.id}
          item={item}
          cursorRef={cursorRef}
          onCollect={isNight ? collectNightStar : collectDayItem}
        />
      ))}

      {/* Physical Joystick Cursor */}
      <div
        ref={cursorRef}
        aria-hidden="true"
        style={{ willChange: "transform" }}
        className="fixed top-0 left-0 w-6 h-6 rounded-full border-2 border-accent bg-accent/30 pointer-events-none z-[60]"
      />

      {/* Bottom-Center: Date & Clock */}
      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-card shadow-card px-8 py-4 rounded-2xl text-center z-20">
        <h2 className="text-xl font-bold text-accent">
          Date {day} ({isNight ? "Night" : "Day"})
        </h2>
        <p className="text-lg font-bold text-accent tabular-nums whitespace-nowrap">Time {clockText}</p>
      </div>

      {/* Right Panel: VIP (Day) vs Security Battery (Night) */}
      {!isNight ? (
        <VipPanel vips={vips} />
      ) : (
        security.used && (
          <aside className="fixed right-8 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-2">
            <div className="w-12 h-44 bg-card shadow-card rounded-xl p-1.5 flex items-end overflow-hidden">
              <div
                className="w-full bg-accent rounded-lg transition-all duration-100 ease-linear"
                style={{
                  height: `${Math.min(100, (security.remainingMs / 15000) * 100)}%`,
                }}
              />
            </div>
            <span className="text-xs font-bold text-center text-sky-text">
              {Math.ceil(security.remainingMs / 1000)}s battery
            </span>
          </aside>
        )
      )}

      <ActivityLog logs={logs} />

      <GameOverModal
        result={gameResult}
        gold={gold}
        day={day}
        onRestart={replayGame}
      />
    </main>
  );
}