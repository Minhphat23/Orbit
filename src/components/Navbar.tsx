"use client";

import Link from "next/link";
import React, { useState } from "react";
import { GlobalNotificationsBell } from "@/components/GlobalNotificationsBell";
import { INSPECTOR_TOGGLE_EVENT } from "@/components/InspectorMode";
import { THEME_OPTIONS } from "@/lib/profile";
import { isSoundMuted, playClick, setSoundMuted } from "@/lib/sounds";
import { getUserLevelBadge } from "@/lib/v3";
import type { ThemeId } from "@/types/database";

export interface NavbarProps {
  rightSlot?: React.ReactNode;
  userEmail?: string | null;
  displayName?: string | null;
  avatarUrl?: string | null;
  xp?: number;
  streakDays?: number;
  theme?: ThemeId;
  onThemeChange?: (next: ThemeId) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  rightSlot,
  userEmail,
  displayName,
  avatarUrl,
  xp = 0,
  streakDays = 0,
  theme = "liquid-glass",
  onThemeChange,
}) => {
  const [muted, setMuted] = useState(() => isSoundMuted());
  const shownName = displayName?.trim() || userEmail?.split("@")[0] || "";
  const initial = (shownName || "S").charAt(0).toUpperCase();
  const level = getUserLevelBadge(xp);

  const handleToggleSound = () => {
    const nextMuted = !muted;
    setSoundMuted(nextMuted);
    setMuted(nextMuted);
    if (!nextMuted) {
      playClick();
    }
  };

  return (
    <header className="glass-nav sticky top-0 z-50 w-full">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
        {/* Left Brand & Nav */}
        <div className="flex items-center gap-4">
          <Link
            href="/projects/chat"
            className="flex items-center gap-2 font-bold text-gray-900 transition-colors hover:text-indigo-600"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 text-white shadow-md shadow-indigo-500/25">
              <svg
                className="h-5 w-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2.4}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"
                />
              </svg>
            </span>
            <span className="text-lg tracking-tight sm:text-xl">Kabanio</span>
          </Link>

          <nav className="hidden items-center gap-1 sm:flex">
            <Link
              href="/projects/chat"
              className="rounded-lg px-3 py-1.5 text-sm font-semibold text-indigo-700 transition-colors hover:bg-white/60"
            >
              💬 Nhắn tin
            </Link>
            <Link
              href="/projects/locket"
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-gray-700 transition-colors hover:bg-white/50 hover:text-indigo-600"
            >
              📸 Locket
            </Link>
            <Link
              href="/projects"
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-gray-700 transition-colors hover:bg-white/50 hover:text-indigo-600"
            >
              📋 Kabanio
            </Link>
            <Link
              href="/projects/my-tasks"
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-gray-700 transition-colors hover:bg-white/50 hover:text-indigo-600"
            >
              Việc của tôi
            </Link>
            <Link
              href="/projects/settings"
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-gray-700 transition-colors hover:bg-white/50 hover:text-indigo-600"
            >
              Cá nhân hóa
            </Link>
          </nav>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2 sm:gap-3">
          {shownName && (
            <span
              title={`${level.title} (${xp} XP, chuỗi ${streakDays} ngày)`}
              className="hidden items-center gap-1 rounded-full border border-amber-200/80 bg-amber-50/85 px-2.5 py-1 text-[11px] font-semibold text-amber-800 lg:inline-flex"
            >
              <span>{level.emoji}</span>
              <span>{xp} XP</span>
              {streakDays > 0 && <span>• 🔥{streakDays}d</span>}
            </span>
          )}
          {onThemeChange && (
            <select
              aria-label="Chọn giao diện"
              value={theme}
              onChange={(e) => onThemeChange(e.target.value as ThemeId)}
              className="rounded-full border border-gray-200 bg-white/70 px-2.5 py-1 text-xs font-medium text-gray-700 outline-none focus:border-indigo-500"
            >
              {THEME_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.name}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() =>
              window.dispatchEvent(new Event(INSPECTOR_TOGGLE_EVENT))
            }
            title="Chế độ Soi hướng dẫn (bấm phím /)"
            aria-label="Chế độ Soi hướng dẫn"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-gray-200 bg-white/70 text-xs font-bold text-indigo-700 transition hover:bg-white"
          >
            ?
          </button>

          <GlobalNotificationsBell />

          <button
            type="button"
            onClick={handleToggleSound}
            title="Bật/tắt âm thanh tương tác"
            aria-label="Bật/tắt âm thanh tương tác"
            aria-pressed={muted}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-gray-200 bg-white/70 text-sm transition hover:bg-white"
          >
            <span suppressHydrationWarning>{muted ? "🔇" : "🔊"}</span>
          </button>

          {shownName && (
            <Link
              href="/projects/settings"
              title="Cài đặt hồ sơ & linh vật AI"
              className="flex items-center gap-2 rounded-full border border-white/60 bg-white/60 py-1 pl-1 pr-3 text-xs font-medium text-gray-700 transition hover:bg-white/90"
            >
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt={shownName}
                  className="h-6 w-6 rounded-full object-cover"
                />
              ) : (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-semibold text-white">
                  {initial}
                </span>
              )}
              <span className="hidden max-w-[120px] truncate sm:inline">
                {shownName}
              </span>
            </Link>
          )}

          {rightSlot}
        </div>
      </div>
    </header>
  );
};
