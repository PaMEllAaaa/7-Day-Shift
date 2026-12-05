"use client";

import { ShieldCheck } from "lucide-react";

export type StoreEvent = "customer" | "thief" | "blocked" | null;

interface StoreProps {
  isNight: boolean;
  securityActive: boolean;
  storeEvent: StoreEvent;
}

export default function Store({
  isNight,
  securityActive,
  storeEvent,
}: StoreProps) {
  const shakeClass =
    storeEvent === "thief"
      ? "animate-store-thief"
      : storeEvent === "customer"
      ? "animate-store-customer"
      : "";

  return (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10 pb-8">
      <div className={`relative flex items-center justify-center ${shakeClass}`}>
        {/* Soft protective glow behind store when Security Mode is ON */}
        {isNight && securityActive && (
          <div className="absolute -inset-6 rounded-3xl bg-online/20 blur-2xl animate-pulse" />
        )}

        {/* Store Image (Day / Night) */}
        <img
          src={isNight ? "/images/store-night.png" : "/images/store-day.png"}
          alt={
            isNight
              ? "Convenience Store at Night"
              : "Convenience Store at Day"
          }
          className={`relative w-48 sm:w-72 md:w-[300px] h-auto object-contain select-none transition-all duration-300 ${
            storeEvent === "thief"
              ? "drop-shadow-[0_0_24px_var(--status-offline)]"
              : isNight && securityActive
              ? "drop-shadow-[0_0_20px_var(--status-online)]"
              : "drop-shadow-xl"
          }`}
        />

        {/* Security Mode Signs near the store */}
        {isNight && securityActive && (
          <>
            {/* Left: Standing Security Yard Sign */}
            <div className="absolute -left-6 sm:-left-12 bottom-3 flex flex-col items-center">
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-foreground/90 border-2 border-online text-online shadow-lg">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <div className="leading-tight text-left">
                  <p className="text-[10px] font-extrabold tracking-wider uppercase">
                    Security On
                  </p>
                  <p className="text-[9px] text-white/85">Store Protected</p>
                </div>
              </div>
              <div className="w-1.5 h-6 bg-foreground/80 rounded-b" />
            </div>

            {/* Top-Right: Blinking Alarm Beacon */}
            <div className="absolute -right-2 sm:-right-6 top-2 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-foreground/90 border border-offline text-white shadow-md">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-offline opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-offline" />
              </span>
              <span className="text-[10px] font-bold tracking-wide uppercase text-offline">
                Alarm Armed
              </span>
            </div>
          </>
        )}

        {/* Brief alert pop-up when security blocks a thief (no store shake) */}
        {storeEvent === "blocked" && (
          <div className="absolute -top-8 px-3 py-1 rounded-full bg-online text-white text-xs font-extrabold shadow-lg">
            THIEF BLOCKED!
          </div>
        )}
      </div>
    </div>
  );
}