"use client";

import { useEffect, useState } from "react";

export interface LogEntry {
  id: string;
  time: string;      // Formatted timestamp e.g. "01:24"
  message: string;   // e.g. "Customer Enter", "Thief Enter", "Security Mode ON"
  type?: "gain" | "loss" | "info";
  createdAt: number; // Date.now() when the event happened
}

interface ActivityLogProps {
  logs: LogEntry[];
  maxVisible?: number;
  fadeAfterMs?: number;
}

export default function ActivityLog({
  logs,
  maxVisible = 5,
  fadeAfterMs = 10000, // Pills completely vanish after 10 seconds
}: ActivityLogProps) {
  const [now, setNow] = useState<number>(0);

  // Lightweight ticker to smoothly fade out aging pills
  useEffect(() => {
    setNow(Date.now());
    const interval = setInterval(() => {
      setNow(Date.now());
    }, 500);
    return () => clearInterval(interval);
  }, []);

  // Keep only logs that haven't expired yet, capped at the latest `maxVisible`
  const activeLogs = logs
    now === 0
      ? []
      : logs
          .filter((log) => now - log.createdAt < fadeAfterMs)
          .slice(-maxVisible);

  // Staggered opacity from oldest (top) to newest (bottom)
  const positionOpacities = [0.25, 0.45, 0.65, 0.85, 1];

  return (
    <aside
      aria-label="Activity Log"
      className="fixed bottom-6 left-8 z-20 flex flex-col justify-end gap-2.5 w-72 pointer-events-none"
    >
      {activeLogs.map((log, index) => {
        // 1. Position fade (pushes older items toward transparency as new ones arrive)
        const offset = maxVisible - activeLogs.length;
        const posOpacity = positionOpacities[index + offset] ?? 1;

        // 2. Time fade (smoothly dissolves during the last 3 seconds of its lifespan)
        const age = now - log.createdAt;
        const remaining = Math.max(0, fadeAfterMs - age);
        const timeOpacity = remaining < 3000 ? remaining / 3000 : 1;

        const finalOpacity = Number((posOpacity * timeOpacity).toFixed(2));

        // Optional semantic text tint for gold events
        const textColorClass =
          log.type === "gain"
            ? "text-gold-gain font-bold"
            : log.type === "loss"
            ? "text-gold-loss font-bold"
            : "text-foreground";

        return (
          <div
            key={log.id}
            style={{ opacity: finalOpacity }}
            className="bg-card shadow-card backdrop-blur-sm px-4 py-2 rounded-full text-xs tracking-tight transition-all duration-500 truncate"
          >
            <span className="opacity-80">{log.time}</span>
            <span> - </span>
            <span className={textColorClass}>{log.message}</span>
          </div>
        );
      })}
    </aside>
  );
}