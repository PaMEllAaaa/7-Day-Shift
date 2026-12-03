"use client";

import Link from "next/link";

export type GameResult = "WIN" | "LOSE" | null;

interface GameOverModalProps {
  result: GameResult;
  gold: number;
  day: number;
  onRestart: () => void;
}

export default function GameOverModal({
  result,
  gold,
  day,
  onRestart,
}: GameOverModalProps) {
  if (!result) return null;

  const isWin = result === "WIN";
  const handleExit = () => {
    window.location.href = "/";
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-md rounded-3xl bg-card shadow-card p-8 text-center flex flex-col items-center gap-4">
        <h2
          className={`text-3xl font-bold ${
            isWin ? "text-online" : "text-red-500"
          }`}
        >
          {isWin ? "You Win!" : "You Lose"}
        </h2>

        <p className="text-sm opacity-85 leading-relaxed">
          {isWin
            ? `Amazing job! You kept the convenience store running for all 7 days and finished with ${gold} Gold.`
            : `Your shop couldn't make it past Day ${day}. Better luck on your next shift!`}
        </p>

        <div className="mt-2 flex w-full gap-3">
          <button
            type="button"
            onClick={onRestart}
            className="flex-1 py-3 rounded-xl bg-accent text-white font-bold hover:opacity-90 transition cursor-pointer"
          >
            Restart
          </button>

          <button
            type="button"
            onClick={handleExit}
            className="flex-1 py-3 rounded-xl bg-foreground/10 hover:bg-foreground/20 font-bold transition cursor-pointer"
          >
            Exit
          </button>
        </div>
      </div>
    </div>
  );
}