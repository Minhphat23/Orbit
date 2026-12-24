"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { getDisplayName } from "@/lib/profile";
import type { ProjectMember, UserProfile } from "@/types/database";

export interface SpinWheelModalProps {
  members: ProjectMember[];
  profilesMap: Record<string, UserProfile>;
  onClose: () => void;
}

const SLICE_COLORS = [
  "#6366f1",
  "#ec4899",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#8b5cf6",
  "#f43f5e",
  "#14b8a6",
] as const;

export function SpinWheelModal({
  members,
  profilesMap,
  onClose,
}: SpinWheelModalProps) {
  const [taskTitle, setTaskTitle] = useState("");
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [winner, setWinner] = useState<ProjectMember | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [onClose]);

  const wheelEntries = useMemo(
    () =>
      members.map((member, index) => ({
        member,
        name: getDisplayName(profilesMap[member.user_id], member.user_email),
        color: SLICE_COLORS[index % SLICE_COLORS.length],
      })),
    [members, profilesMap]
  );

  const sliceDeg = wheelEntries.length > 0 ? 360 / wheelEntries.length : 360;

  const wheelBackground = useMemo(() => {
    if (wheelEntries.length === 0) {
      return "conic-gradient(#e2e8f0 0deg 360deg)";
    }
    const stops = wheelEntries.map((entry, idx) => {
      const start = idx * sliceDeg;
      const end = (idx + 1) * sliceDeg;
      return `${entry.color} ${start}deg ${end}deg`;
    });
    return `conic-gradient(from 0deg, ${stops.join(", ")})`;
  }, [wheelEntries, sliceDeg]);

  const handleSpin = () => {
    if (spinning || wheelEntries.length === 0) return;

    const chosenIndex = Math.floor(Math.random() * wheelEntries.length);
    const jitter = (Math.random() - 0.5) * sliceDeg * 0.55;
    const targetSliceAngle = chosenIndex * sliceDeg + sliceDeg / 2 + jitter;
    const targetMod = (360 - (targetSliceAngle % 360) + 360) % 360;
    const currentMod = ((rotation % 360) + 360) % 360;
    const delta = (targetMod - currentMod + 360) % 360;
    const nextRotation = rotation + 360 * 6 + delta;

    setWinner(null);
    setSpinning(true);
    setRotation(nextRotation);

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setSpinning(false);
      setWinner(wheelEntries[chosenIndex].member);
      timerRef.current = null;
    }, 3050);
  };

  const winnerName = winner
    ? getDisplayName(profilesMap[winner.user_id], winner.user_email)
    : "";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Vòng quay chia việc ngẫu nhiên"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-modal relative w-full max-w-md rounded-3xl border border-white/80 bg-white/95 p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              🎡 Vòng quay nhân phẩm
            </h2>
            <p className="text-xs text-slate-500">
              Chọn ngẫu nhiên thành viên nhận nhiệm vụ công bằng, vui vẻ!
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-full px-2.5 py-1 text-sm font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            ✕
          </button>
        </div>

        <label className="mb-5 block">
          <span className="mb-1.5 block text-xs font-medium text-slate-700">
            Việc cần quay (tuỳ chọn)
          </span>
          <input
            type="text"
            value={taskTitle}
            onChange={(e) => setTaskTitle(e.target.value)}
            placeholder="Việc cần quay (vd: Thuyết trình mở đầu)"
            disabled={spinning}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 disabled:opacity-60"
          />
        </label>

        {wheelEntries.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 py-10 text-center text-sm text-slate-500">
            Nhóm chưa có thành viên để quay.
          </div>
        ) : (
          <div className="flex flex-col items-center">
            <div className="relative mb-5 flex items-center justify-center">
              {/* Top Pointer */}
              <div
                aria-hidden="true"
                className="absolute -top-3 left-1/2 z-20 -translate-x-1/2"
              >
                <div className="h-0 w-0 border-x-[11px] border-t-[18px] border-x-transparent border-t-rose-500 drop-shadow-md" />
              </div>

              {/* Spinning Wheel */}
              <div
                className="relative h-64 w-64 overflow-hidden rounded-full border-4 border-white shadow-xl"
                style={{
                  background: wheelBackground,
                  transform: `rotate(${rotation}deg)`,
                  transition: "transform 3s cubic-bezier(0.17, 0.67, 0.12, 0.99)",
                }}
              >
                {wheelEntries.map((entry, index) => {
                  const midAngle = index * sliceDeg + sliceDeg / 2;
                  return (
                    <div
                      key={entry.member.user_id}
                      className="pointer-events-none absolute inset-0 flex items-start justify-center"
                      style={{ transform: `rotate(${midAngle}deg)` }}
                    >
                      <span className="mt-5 max-w-[78px] truncate rounded-full bg-black/25 px-2 py-0.5 text-[11px] font-bold text-white drop-shadow">
                        {entry.name}
                      </span>
                    </div>
                  );
                })}

                <div className="absolute top-1/2 left-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-slate-900 text-base text-white shadow-md">
                  🎯
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSpin}
              disabled={spinning}
              className="w-full rounded-2xl bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-500 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-65"
            >
              {spinning ? "Đang quay..." : "🎡 Quay ngay!"}
            </button>

            {winner && !spinning && (
              <div className="mt-4 w-full rounded-2xl border border-emerald-200 bg-emerald-50/90 p-3.5 text-center shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                  🎉 Chúc mừng người được chọn!
                </p>
                <p className="mt-1 text-lg font-extrabold text-emerald-950">
                  {winnerName}
                </p>
                {taskTitle.trim() && (
                  <p className="mt-0.5 text-xs text-emerald-800">
                    Nhiệm vụ: <span className="font-semibold">{taskTitle.trim()}</span>
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default SpinWheelModal;
