"use client";

import React from "react";

export interface OrbitStickerItem {
  id: string;
  label: string;
  emoji: string;
  caption: string;
  bgTint: string;
}

export const ORBIT_STICKERS: readonly OrbitStickerItem[] = [
  {
    id: "hi",
    label: "Chào",
    emoji: "👋",
    caption: "Xin chào!",
    bgTint: "bg-cobalt-tint",
  },
  {
    id: "ok",
    label: "Okie",
    emoji: "👌",
    caption: "Okie luôn",
    bgTint: "bg-bubble-in",
  },
  {
    id: "love",
    label: "Thả tim",
    emoji: "💙",
    caption: "Yêu lắm",
    bgTint: "bg-cobalt-tint",
  },
  {
    id: "haha",
    label: "Haha",
    emoji: "😆",
    caption: "Cười xỉu",
    bgTint: "bg-bubble-in",
  },
  {
    id: "wow",
    label: "Wow",
    emoji: "🤩",
    caption: "Đỉnh quá!",
    bgTint: "bg-cobalt-tint",
  },
  {
    id: "cry",
    label: "Hu hu",
    emoji: "🥹",
    caption: "Thương quá",
    bgTint: "bg-bubble-in",
  },
  {
    id: "coffee",
    label: "Cafe",
    emoji: "☕",
    caption: "Uống cafe nha",
    bgTint: "bg-cobalt-tint",
  },
  {
    id: "gg",
    label: "GG",
    emoji: "🏆",
    caption: "Quá đỉnh GG",
    bgTint: "bg-bubble-in",
  },
  {
    id: "sleep",
    label: "Ngủ",
    emoji: "🌙",
    caption: "Ngủ ngon",
    bgTint: "bg-cobalt-tint",
  },
  {
    id: "fire",
    label: "Cháy",
    emoji: "🔥",
    caption: "Cháy quá!",
    bgTint: "bg-bubble-in",
  },
  {
    id: "sorry",
    label: "Xin lỗi",
    emoji: "🙏",
    caption: "Xin lỗi nha",
    bgTint: "bg-cobalt-tint",
  },
  {
    id: "party",
    label: "Tiệc",
    emoji: "🎉",
    caption: "Quẩy lên!",
    bgTint: "bg-bubble-in",
  },
] as const;

const STICKER_REGEX = /^\[sticker:([a-z0-9_-]+)\]$/;

export function isStickerMessage(content?: string | null): string | null {
  if (!content) return null;
  const match = content.trim().match(STICKER_REGEX);
  return match ? match[1] : null;
}

export function OrbitStickerView({ stickerId }: { stickerId: string }) {
  const sticker = ORBIT_STICKERS.find((item) => item.id === stickerId);

  const emoji = sticker?.emoji ?? "✨";
  const caption = sticker?.caption ?? stickerId;
  const bgTint = sticker?.bgTint ?? "bg-cobalt-tint";

  return (
    <div
      className={`relative flex h-28 w-28 select-none flex-col items-center justify-between overflow-hidden rounded-3xl border border-line ${bgTint} p-2.5 shadow-sm`}
      aria-label={caption}
    >
      {/* Delft-blue Porcelain & Orbit decorative motif */}
      <svg
        viewBox="0 0 112 112"
        fill="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full text-cobalt/15"
      >
        <circle
          cx="56"
          cy="48"
          r="38"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeDasharray="4 4"
        />
        <circle
          cx="56"
          cy="48"
          r="26"
          stroke="currentColor"
          strokeWidth="1"
        />
        <path
          d="M14 22C18 14 26 12 30 14M98 22C94 14 86 12 82 14"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <circle cx="20" cy="48" r="2" fill="currentColor" />
        <circle cx="92" cy="48" r="2" fill="currentColor" />
      </svg>

      <div className="relative z-10 flex flex-1 items-center justify-center">
        <span className="text-[44px] leading-none drop-shadow-xs">
          {emoji}
        </span>
      </div>

      <span className="relative z-10 max-w-full truncate rounded-full border border-line bg-surface/95 px-2.5 py-0.5 text-[11px] font-bold tracking-tight text-cobalt shadow-2xs">
        {caption}
      </span>
    </div>
  );
}

export function StickerPicker({
  open,
  onSelect,
  onClose,
}: {
  open: boolean;
  onSelect: (stickerToken: string) => void;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="porcelain-glass w-76 overflow-hidden rounded-3xl border border-line bg-surface shadow-xl sm:w-84"
      role="dialog"
      aria-label="Chọn nhãn dán Orbit"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-cobalt-tint text-xs text-cobalt">
            ✦
          </span>
          <span className="text-xs font-bold tracking-tight text-ink">
            Orbit Stickers
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng bảng nhãn dán"
          className="flex h-6 w-6 items-center justify-center rounded-full text-xs text-muted transition hover:bg-bubble-in hover:text-ink"
        >
          ✕
        </button>
      </div>

      <div className="grid max-h-64 grid-cols-4 gap-1.5 overflow-y-auto p-2.5">
        {ORBIT_STICKERS.map((sticker) => (
          <button
            key={sticker.id}
            type="button"
            onClick={() => onSelect(`[sticker:${sticker.id}]`)}
            title={sticker.caption}
            className="group flex flex-col items-center justify-center gap-1 rounded-2xl border border-transparent bg-page/60 px-1.5 py-2 transition hover:border-cobalt/25 hover:bg-cobalt-tint active:scale-95"
          >
            <span className="text-2xl leading-none transition-transform group-hover:scale-110">
              {sticker.emoji}
            </span>
            <span className="max-w-full truncate text-[10px] font-semibold text-stone-blue group-hover:text-cobalt">
              {sticker.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
