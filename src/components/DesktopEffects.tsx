"use client";

import { useEffect, useState } from "react";
import { WALLPAPER_EVENT, getSavedWallpaper } from "@/lib/v5";

const DESKTOP_FX_QUERY =
  "(hover: hover) and (min-width: 768px) and (prefers-reduced-motion: no-preference)";

const GLASS_CARD_SELECTOR =
  ".glass-surface, article.rounded-2xl, article.rounded-lg, section.rounded-2xl";

export function DesktopEffects() {
  const [wallpaper, setWallpaper] = useState(() => getSavedWallpaper());

  useEffect(() => {
    const syncWallpaper = () => setWallpaper(getSavedWallpaper());
    window.addEventListener(WALLPAPER_EVENT, syncWallpaper);
    return () => window.removeEventListener(WALLPAPER_EVENT, syncWallpaper);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!window.matchMedia(DESKTOP_FX_QUERY).matches) return;

    let activeCard: HTMLElement | null = null;
    let rafId = 0;
    let lastEvent: PointerEvent | null = null;

    const applyGlare = () => {
      rafId = 0;
      const e = lastEvent;
      if (!e) return;

      const target = e.target as HTMLElement | null;
      const card = target?.closest(GLASS_CARD_SELECTOR) as HTMLElement | null;

      if (activeCard && activeCard !== card) {
        activeCard.style.setProperty("--glare-op", "0");
      }
      activeCard = card;

      if (!card) return;
      const rect = card.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const angle =
        (Math.atan2(y - rect.height / 2, x - rect.width / 2) * 180) / Math.PI +
        90;

      card.style.setProperty("--mx", `${x.toFixed(1)}px`);
      card.style.setProperty("--my", `${y.toFixed(1)}px`);
      card.style.setProperty("--rim-angle", `${angle.toFixed(1)}deg`);
      card.style.setProperty("--glare-op", "1");
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      lastEvent = e;
      if (!rafId) {
        rafId = window.requestAnimationFrame(applyGlare);
      }
    };

    const handlePointerLeave = () => {
      if (activeCard) {
        activeCard.style.setProperty("--glare-op", "0");
        activeCard = null;
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const target = e.target as HTMLElement | null;
      const btn = target?.closest("button") as HTMLButtonElement | null;
      if (!btn || btn.disabled) return;

      const rect = btn.getBoundingClientRect();
      if (rect.width < 24 || rect.height < 20) return;

      const computedPos = window.getComputedStyle(btn).position;
      if (computedPos === "static") {
        btn.style.position = "relative";
      }
      btn.style.overflow = "hidden";

      const dot = document.createElement("span");
      dot.className = "liquid-ripple-dot";
      const size = Math.max(rect.width, rect.height) * 0.85;
      dot.style.width = `${size}px`;
      dot.style.height = `${size}px`;
      dot.style.left = `${e.clientX - rect.left}px`;
      dot.style.top = `${e.clientY - rect.top}px`;
      btn.appendChild(dot);

      window.setTimeout(() => dot.remove(), 580);
    };

    document.addEventListener("pointermove", handlePointerMove, {
      passive: true,
    });
    document.addEventListener("mouseleave", handlePointerLeave);
    document.addEventListener("pointerdown", handlePointerDown, {
      passive: true,
    });

    return () => {
      document.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("mouseleave", handlePointerLeave);
      document.removeEventListener("pointerdown", handlePointerDown);
      if (rafId) window.cancelAnimationFrame(rafId);
      if (activeCard) activeCard.style.setProperty("--glare-op", "0");
    };
  }, []);

  return (
    <>
      <div aria-hidden="true" className="glass-ambient-bg no-print" />
      {wallpaper.dataUrl && (
        <div
          aria-hidden="true"
          className="glass-custom-photo-bg no-print"
          style={{
            backgroundImage: `url(${wallpaper.dataUrl})`,
            filter: `blur(${wallpaper.blurPx}px)`,
          }}
        />
      )}
    </>
  );
}

export default DesktopEffects;
