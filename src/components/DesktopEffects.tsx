"use client";

import { useEffect, useRef } from "react";

const DESKTOP_FX_QUERY =
  "(hover: hover) and (pointer: fine) and (min-width: 1024px) and (prefers-reduced-motion: no-preference)";

export function DesktopEffects() {
  const glowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mql = window.matchMedia(DESKTOP_FX_QUERY);
    if (!mql.matches) return;

    let rafId = 0;
    let targetX = window.innerWidth / 2;
    let targetY = window.innerHeight / 2;

    const updateGlow = () => {
      rafId = 0;
      const el = glowRef.current;
      if (!el) return;
      el.style.transform = `translate3d(${targetX - 220}px, ${targetY - 220}px, 0)`;
      el.style.opacity = "1";
    };

    const handleMove = (e: MouseEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateGlow);
      }
    };

    const handleLeave = () => {
      if (glowRef.current) {
        glowRef.current.style.opacity = "0";
      }
    };

    window.addEventListener("mousemove", handleMove, { passive: true });
    document.addEventListener("mouseleave", handleLeave);

    return () => {
      window.removeEventListener("mousemove", handleMove);
      document.removeEventListener("mouseleave", handleLeave);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="desktop-fx-layer no-print pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      {/* Ambient floating aurora orbs (hidden on mobile via CSS media query) */}
      <div className="fx-orb fx-orb-1" />
      <div className="fx-orb fx-orb-2" />
      <div className="fx-orb fx-orb-3" />

      {/* Smooth cursor spotlight glow */}
      <div ref={glowRef} className="fx-cursor-glow" />
    </div>
  );
}

export default DesktopEffects;
