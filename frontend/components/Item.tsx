"use client";

import { useEffect, useRef, type RefObject } from "react";
import { Bomb, Ticket, Star } from "lucide-react";
import type { BackendItem } from "@/hooks/useGameBackend";

const ITEM_ICON = {
  coin: (
    <Ticket className="w-11 h-11 text-amber-400 fill-amber-300 drop-shadow-[0_4px_8px_rgba(0,0,0,0.35)]" />
  ),
  bomb: (
    <Bomb className="w-11 h-11 text-slate-900 fill-gray-600 drop-shadow-[0_4px_10px_rgba(220,38,38,0.55)]" />
  ),
  star: (
    <Star className="w-11 h-11 text-yellow-300 fill-yellow-200 drop-shadow-[0_0_12px_rgba(253,224,71,0.85)]" />
  ),
} as const;

interface ItemProps {
  item: BackendItem;
  cursorRef: RefObject<HTMLDivElement | null>;
  onCollect: (id: string) => void;
}

export default function Item({ item, cursorRef, onCollect }: ItemProps) {
  const itemRef = useRef<HTMLDivElement | null>(null);
  const collectedRef = useRef(false);

  const { id, kind, x, y: starY, spawnedAt, expiresAt } = item;

  const handleCollect = () => {
    if (collectedRef.current) return;
    collectedRef.current = true;
    if (itemRef.current) itemRef.current.style.opacity = "0";
    onCollect(id);
  };

  useEffect(() => {
    const el = itemRef.current;
    if (!el) return;

    const isStar = kind === "star";
    const lifetimeMs = Math.max(200, expiresAt - spawnedAt);
    const spawnX = 16 + x * 68; // 16vw–84vw (clear of side panels)
    const fixedY = 18 + (starY ?? 0.5) * 40; // 18vh–58vh (clear of top HUD & bottom clock)
    const startTime = performance.now();
    let frameId: number;

    el.style.opacity = "1";
    el.style.transform = `translate3d(${spawnX}vw, ${
      isStar ? fixedY : -6
    }vh, 0) translate(-50%, -50%)`;

    const animate = (now: number) => {
      const progress = Math.min(1, (now - startTime) / lifetimeMs);

      if (isStar) {
        // Night star: stays still and gradually fades out over its exact lifetime
        el.style.opacity = String(1 - progress);
      } else {
        // Day coin/bomb: falls from top (-6vh) to bottom (106vh) over its exact lifetime
        const currentY = -6 + progress * 112;
        el.style.transform = `translate3d(${spawnX}vw, ${currentY}vh, 0) translate(-50%, -50%)`;
      }

      // Auto-collect when joystick cursor overlaps the icon
      if (cursorRef.current && !collectedRef.current) {
        const c = cursorRef.current.getBoundingClientRect();
        const rect = el.getBoundingClientRect();
        const hit =
          c.left < rect.right &&
          c.right > rect.left &&
          c.top < rect.bottom &&
          c.bottom > rect.top;

        if (hit) {
          handleCollect();
          return;
        }
      }

      if (progress < 1 && !collectedRef.current) {
        frameId = requestAnimationFrame(animate);
      }
    };

    frameId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frameId);
  }, [id, kind, x, starY, spawnedAt, expiresAt, cursorRef, onCollect]);

  return (
    <div
      ref={itemRef}
      onClick={handleCollect}
      style={{
        transform: "translate3d(-100vw, -100vh, 0)",
        willChange: "transform, opacity",
      }}
      className="fixed top-0 left-0 cursor-pointer select-none z-30"
    >
      {ITEM_ICON[kind]}
    </div>
  );
}