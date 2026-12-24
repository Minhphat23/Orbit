"use client";

import React, { useEffect, useState } from "react";

interface CountdownBadgeProps {
  deadline: string | null;
  done?: boolean;
  prefix?: string;
  compact?: boolean;
}

function parseEndOfDay(dateStr: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!match) {
    const ms = Date.parse(dateStr);
    return Number.isNaN(ms) ? null : ms;
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  return new Date(year, month, day, 23, 59, 59, 999).getTime();
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatDiff(diffMs: number): string {
  const abs = Math.abs(diffMs);
  const totalSeconds = Math.floor(abs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) {
    return `${days} ngày ${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
  }
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
}

export function CountdownBadge({
  deadline,
  done = false,
  prefix,
  compact = false,
}: CountdownBadgeProps) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (!deadline || done) return;
    const tick = () => setNow(Date.now());
    const initTimer = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(id);
    };
  }, [deadline, done]);

  if (!deadline) return null;

  if (done) {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full border border-emerald-200/80 bg-emerald-50/90 font-medium text-emerald-700 ${
          compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs"
        }`}
      >
        ✓ Đã hoàn thành
      </span>
    );
  }

  const targetMs = parseEndOfDay(deadline);
  if (targetMs === null) return null;

  if (now === null) {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-white/70 font-mono text-slate-600 ${
          compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs"
        }`}
      >
        ⏱ {deadline.slice(0, 10)}
      </span>
    );
  }

  const diff = targetMs - now;
  const isOverdue = diff < 0;
  const isUrgent = !isOverdue && diff <= 48 * 3600 * 1000;

  const toneClass = isOverdue
    ? "border-rose-300/90 bg-rose-50/95 text-rose-700"
    : isUrgent
      ? "border-amber-300/90 bg-amber-50/95 text-amber-800"
      : "border-indigo-200/80 bg-indigo-50/85 text-indigo-700";

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-mono font-semibold tabular-nums ${toneClass} ${
        compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs"
      }`}
      title={`Hạn chót: ${deadline.slice(0, 10)}`}
    >
      <span className={isOverdue || isUrgent ? "animate-pulse" : ""}>
        {isOverdue ? "🔥" : "⏱"}
      </span>
      {prefix ? <span className="font-sans font-medium">{prefix}</span> : null}
      <span>
        {isOverdue ? `Quá hạn ${formatDiff(diff)}` : `Còn ${formatDiff(diff)}`}
      </span>
    </span>
  );
}

export default CountdownBadge;
