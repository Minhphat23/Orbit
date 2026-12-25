"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { OrbitLogo } from "@/components/OrbitLogo";
import {
  hasPinEnabled,
  isSessionUnlocked,
  markSessionUnlocked,
  verifyAppPin,
} from "@/lib/pinLock";

const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

export function PinLockOverlay() {
  const [locked, setLocked] = useState(false);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [shaking, setShaking] = useState(false);
  const shakeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setLocked(hasPinEnabled() && !isSessionUnlocked());
    });
    return () => {
      cancelAnimationFrame(frame);
      if (shakeTimerRef.current) {
        clearTimeout(shakeTimerRef.current);
      }
    };
  }, []);

  const triggerShake = useCallback(() => {
    setShaking(true);
    if (shakeTimerRef.current) {
      clearTimeout(shakeTimerRef.current);
    }
    shakeTimerRef.current = setTimeout(() => {
      setShaking(false);
    }, 420);
  }, []);

  const handleDigit = useCallback(
    async (digit: string) => {
      if (verifying || pin.length >= 4) return;

      const nextPin = `${pin}${digit}`;
      setPin(nextPin);
      if (error) setError("");

      if (nextPin.length === 4) {
        setVerifying(true);
        const valid = await verifyAppPin(nextPin);
        setVerifying(false);

        if (valid) {
          markSessionUnlocked();
          setPin("");
          setError("");
          setLocked(false);
        } else {
          setPin("");
          setError("Mã PIN không đúng. Vui lòng thử lại.");
          triggerShake();
        }
      }
    },
    [error, pin, triggerShake, verifying]
  );

  const handleClear = useCallback(() => {
    if (verifying) return;
    setPin("");
    setError("");
  }, [verifying]);

  const handleBackspace = useCallback(() => {
    if (verifying || pin.length === 0) return;
    setPin((prev) => prev.slice(0, -1));
    if (error) setError("");
  }, [error, pin.length, verifying]);

  useEffect(() => {
    if (!locked) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (/^\d$/.test(event.key)) {
        event.preventDefault();
        void handleDigit(event.key);
      } else if (event.key === "Backspace") {
        event.preventDefault();
        handleBackspace();
      } else if (event.key === "Escape") {
        event.preventDefault();
        handleClear();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleBackspace, handleClear, handleDigit, locked]);

  if (!locked) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-page px-6 py-8 text-ink"
      role="dialog"
      aria-modal="true"
      aria-label="Khóa ứng dụng Orbit"
    >
      <style>{`
        @keyframes orbitPinShake {
          0%, 100% { transform: translateX(0); }
          20% { transform: translateX(-8px); }
          40% { transform: translateX(8px); }
          60% { transform: translateX(-6px); }
          80% { transform: translateX(6px); }
        }
        .orbit-pin-shake {
          animation: orbitPinShake 0.38s ease-in-out;
        }
      `}</style>

      <div className="flex w-full max-w-xs flex-col items-center rounded-3xl border border-line bg-surface px-6 py-8 shadow-sm">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-cobalt-tint">
          <OrbitLogo size={38} />
        </div>

        <h1 className="text-lg font-semibold tracking-tight text-ink">
          Mở khóa Orbit
        </h1>
        <p className="mt-1 text-center text-xs text-muted">
          Nhập mã PIN 4 chữ số để tiếp tục
        </p>

        <div
          className={`mt-6 flex items-center justify-center gap-4 ${
            shaking ? "orbit-pin-shake" : ""
          }`}
          aria-label={`Đã nhập ${pin.length} trên 4 chữ số`}
        >
          {[0, 1, 2, 3].map((index) => {
            const filled = index < pin.length;
            return (
              <span
                key={index}
                className={`h-3.5 w-3.5 rounded-full border transition-all duration-150 ${
                  filled
                    ? "scale-110 border-transparent bg-cobalt"
                    : "border-line bg-bubble-in"
                }`}
              />
            );
          })}
        </div>

        <p
          className="mt-3 min-h-[1.25rem] text-center text-xs font-medium"
          style={{ color: error ? "var(--danger)" : "transparent" }}
          role="status"
          aria-live="polite"
        >
          {error || " "}
        </p>

        <div className="mt-4 grid w-full grid-cols-3 gap-3">
          {DIGITS.map((digit) => (
            <button
              key={digit}
              type="button"
              disabled={verifying}
              onClick={() => void handleDigit(digit)}
              className="flex h-14 items-center justify-center rounded-2xl border border-line bg-bubble-in text-xl font-semibold text-ink transition-colors hover:bg-cobalt-tint hover:text-cobalt active:bg-cobalt active:text-white disabled:opacity-50"
            >
              {digit}
            </button>
          ))}

          <button
            type="button"
            disabled={verifying || (pin.length === 0 && !error)}
            onClick={handleClear}
            className="flex h-14 items-center justify-center rounded-2xl border border-line bg-surface text-sm font-medium text-muted transition-colors hover:bg-cobalt-tint hover:text-cobalt active:bg-cobalt-tint disabled:opacity-45"
          >
            Xóa
          </button>

          <button
            type="button"
            disabled={verifying}
            onClick={() => void handleDigit("0")}
            className="flex h-14 items-center justify-center rounded-2xl border border-line bg-bubble-in text-xl font-semibold text-ink transition-colors hover:bg-cobalt-tint hover:text-cobalt active:bg-cobalt active:text-white disabled:opacity-50"
          >
            0
          </button>

          <button
            type="button"
            disabled={verifying || pin.length === 0}
            onClick={handleBackspace}
            aria-label="Xóa một chữ số"
            className="flex h-14 items-center justify-center rounded-2xl border border-line bg-surface text-lg font-medium text-muted transition-colors hover:bg-cobalt-tint hover:text-cobalt active:bg-cobalt-tint disabled:opacity-45"
          >
            ⌫
          </button>
        </div>
      </div>
    </div>
  );
}
