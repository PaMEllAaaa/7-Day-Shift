"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Sun, Moon } from "lucide-react";
import { useGameBackend } from "@/hooks/useGameBackend";

export default function HomePage() {
  const router = useRouter();
  const { cursorRef } = useGameBackend(false);

  const handleStart = () => {
    router.push("/game");
  };

  // Allows starting with Enter, Space, or KY-023 Joystick Switch press
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        handleStart();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <main className="w-screen h-screen bg-white text-black flex flex-col items-center justify-center px-6">
      <div className="relative flex flex-col items-center max-w-2xl text-center">
        
        {/* Top-Left Pixel Sun Icon */}
        <Sun
          className="w-7 h-7 text-black absolute -top-2 -left-2 md:-left-2"
          strokeWidth={2.2}
          aria-hidden="true"
        />

        {/* Main Title */}
        <h1 className="text-4xl md:text-5xl font-bold tracking-tight leading-snug">
          7-Day Shift
          <br />
          at Convenience Store
        </h1>

        {/* Rules List */}
        <div className="mt-4 text-xs md:text-sm leading-relaxed space-y-0.5 text-neutral-900 md:whitespace-nowrap">
          <p>Rules</p>
          <p>1. If the store’s gold is negative, you die.</p>
          <p>2. At day shift, collect items from the sky to enter prime time and get more customers.</p>
          <p>3. At night shift, you can trigger the convenience store’s security mode to protect the store from thieves.</p>
          <p>4. Collect stars to slow down battery bar.</p>
        </div>

        {/* Bottom-Right Crescent Moon Icon */}
        <Moon
          className="w-6 h-6 text-black fill-black absolute bottom-20 -right-2 md:-right-8"
          strokeWidth={2}
          aria-hidden="true"
        />

        {/* Start Button */}
        <button
          onClick={handleStart}
          className="mt-10 px-14 py-3.5 text-2xl border-2 border-black rounded-2xl bg-white hover:bg-neutral-100 active:scale-95 transition-all cursor-pointer"
        >
          Start
        </button>
      </div>

      {/* Physical Joystick Cursor */}
      <div
        ref={cursorRef}
        aria-hidden="true"
        style={{ willChange: "transform" }}
        className="fixed top-0 left-0 w-6 h-6 rounded-full border-2 border-black bg-black/20 pointer-events-none z-50"
      />
    </main>
  );
}