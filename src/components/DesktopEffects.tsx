"use client";

import { useEffect, useRef } from "react";

const DESKTOP_FX_QUERY =
  "(hover: hover) and (min-width: 768px) and (prefers-reduced-motion: no-preference)";

export function DesktopEffects() {
  const glowRef = useRef<HTMLDivElement | null>(null);
  const dotRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!window.matchMedia(DESKTOP_FX_QUERY).matches) return;

    let rafId = 0;
    let targetX = window.innerWidth / 2;
    let targetY = window.innerHeight / 2;
    let currentX = targetX;
    let currentY = targetY;
    let visible = false;

    const animate = () => {
      currentX += (targetX - currentX) * 0.18;
      currentY += (targetY - currentY) * 0.18;

      if (glowRef.current) {
        glowRef.current.style.transform = `translate3d(${currentX - 240}px, ${currentY - 240}px, 0)`;
        glowRef.current.style.opacity = visible ? "1" : "0";
      }
      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${targetX - 10}px, ${targetY - 10}px, 0)`;
        dotRef.current.style.opacity = visible ? "1" : "0";
      }

      if (
        visible &&
        (Math.abs(targetX - currentX) > 0.4 ||
          Math.abs(targetY - currentY) > 0.4)
      ) {
        rafId = window.requestAnimationFrame(animate);
      } else {
        rafId = 0;
      }
    };

    const handleMove = (e: MouseEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      visible = true;
      if (!rafId) {
        rafId = window.requestAnimationFrame(animate);
      }
    };

    const handleLeave = () => {
      visible = false;
      if (glowRef.current) glowRef.current.style.opacity = "0";
      if (dotRef.current) dotRef.current.style.opacity = "0";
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
    <>
      <div
        aria-hidden="true"
        className="desktop-fx-layer no-print pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        <div className="fx-orb fx-orb-1" />
        <div className="fx-orb fx-orb-2" />
        <div className="fx-orb fx-orb-3" />
      </div>

      <div
        aria-hidden="true"
        className="desktop-fx-layer no-print pointer-events-none fixed inset-0 z-30 overflow-hidden"
      >
        <div ref={glowRef} className="fx-cursor-glow" />
        <div ref={dotRef} className="fx-cursor-ring" />
      </div>
    </>
  );
}

export default DesktopEffects;
