"use client";

import React, { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/Avatar";
import {
  OrbitStickerView,
  isStickerMessage,
} from "@/components/StickerPicker";
import { VoicePlayer } from "@/components/VoicePlayer";
import { callOrbitAi } from "@/lib/aiClient";
import { QUICK_REACTIONS } from "@/lib/chat";
import { formatFileSize } from "@/lib/media";
import type { Message } from "@/types/orbit";

export interface SeenUser {
  user_id: string;
  name: string;
  avatar_url?: string;
}

interface LinkPreviewData {
  title: string;
  description: string;
  image: string;
  siteName: string;
  url: string;
}

const linkPreviewCache = new Map<string, LinkPreviewData | null>();
const URL_REGEX = /(https?:\/\/[^\s<>"{}|\\^`[\]]+)/i;

function extractFirstUrl(text?: string | null): string | null {
  if (!text) return null;
  const m = text.match(URL_REGEX);
  return m ? m[1] : null;
}

function LinkPreviewCard({ url, isMine }: { url: string; isMine: boolean }) {
  const [preview, setPreview] = useState<LinkPreviewData | null>(() =>
    linkPreviewCache.has(url) ? linkPreviewCache.get(url) ?? null : null
  );

  useEffect(() => {
    if (linkPreviewCache.has(url)) return;
    let active = true;
    const load = async () => {
      try {
        const res = await callOrbitAi<LinkPreviewData>("/api/link-preview", {
          url,
        });
        const valid = res?.title ? res : null;
        linkPreviewCache.set(url, valid);
        if (active && valid) setPreview(valid);
      } catch {
        linkPreviewCache.set(url, null);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [url]);

  if (!preview) return null;

  return (
    <a
      href={preview.url || url}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => e.stopPropagation()}
      className={`mt-1.5 block overflow-hidden rounded-2xl border text-left transition ${
        isMine
          ? "border-white/25 bg-white/10 text-white hover:bg-white/15"
          : "border-line bg-surface text-ink hover:border-cobalt/40"
      }`}
    >
      {preview.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={preview.image}
          alt={preview.title}
          className="h-28 w-full object-cover"
        />
      )}
      <div className="px-3 py-2">
        <p
          className={`text-[10px] font-semibold uppercase tracking-wide ${
            isMine ? "text-white/75" : "text-stone-blue"
          }`}
        >
          {preview.siteName}
        </p>
        <p className="mt-0.5 line-clamp-2 text-xs font-semibold">
          {preview.title}
        </p>
        {preview.description && (
          <p
            className={`mt-0.5 line-clamp-2 text-[11px] ${
              isMine ? "text-white/80" : "text-muted"
            }`}
          >
            {preview.description}
          </p>
        )}
      </div>
    </a>
  );
}

interface MessageBubbleProps {
  msg: Message;
  currentUserId?: string;
  isMine: boolean;
  isGroup: boolean;
  showSenderMeta: boolean;
  senderLabel: string;
  senderAvatar?: string | null;
  repliedMsg?: Message | null;
  seenBy?: SeenUser[];
  highlighted?: boolean;
  onReply: (msg: Message) => void;
  onReact: (msg: Message, emoji: string) => void;
  onImageClick: (url: string) => void;
  onOpenViewOnce?: (msg: Message) => void;
  onOpenContact?: (targetUserId: string, contactName: string) => void;
  onCopy: (msg: Message) => void;
  onForward: (msg: Message) => void;
  onPin: (msg: Message) => void;
  onEdit: (msg: Message) => void;
  onUnsend: (msg: Message) => void;
  onRetry?: (msg: Message) => void;
  onCallBack?: (mode: "audio" | "video") => void;
}

const EXTRA_REACTIONS = [
  "🔥", "👏", "🎉", "🥳", "🥰", "😘", "😎", "🤩",
  "🤔", "😅", "🤣", "😭", "😱", "🤯", "🥺", "🙏",
  "💯", "✨", "⚡", "🌟", "💪", "🤝", "👌", "✌️",
  "🫶", "👀", "💀", "🤡", "🫡", "😴", "☕", "🎵",
];

const SWIPE_THRESHOLD = 46;
const SWIPE_MAX = 72;
const LONG_PRESS_MS = 300;

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

function vibrate(ms: number): void {
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.vibrate === "function"
  ) {
    try {
      navigator.vibrate(ms);
    } catch {
      // ignore
    }
  }
}

export function MessageBubble({
  msg,
  currentUserId,
  isMine,
  isGroup,
  showSenderMeta,
  senderLabel,
  senderAvatar,
  repliedMsg,
  seenBy = [],
  highlighted = false,
  onReply,
  onReact,
  onImageClick,
  onOpenViewOnce,
  onOpenContact,
  onCopy,
  onForward,
  onPin,
  onEdit,
  onUnsend,
  onRetry,
  onCallBack,
}: MessageBubbleProps) {
  const [swipeX, setSwipeX] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const [dockOpen, setDockOpen] = useState(false);
  const [moreEmojiOpen, setMoreEmojiOpen] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [translatedText, setTranslatedText] = useState<string | null>(null);
  const [translating, setTranslating] = useState(false);

  const dockRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startPointRef = useRef<{ x: number; y: number } | null>(null);
  const gestureModeRef = useRef<"idle" | "swipe" | "react">("idle");
  const hapticFiredRef = useRef(false);
  const swipeXRef = useRef(0);
  const hoveredIdxRef = useRef<number | null>(null);
  const lastTapRef = useRef<number>(0);

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearLongPress();
  }, []);

  useEffect(() => {
    if (!dockOpen) return;
    const handleOutside = (e: PointerEvent) => {
      const node = e.target as Node;
      if (
        gestureModeRef.current === "react" ||
        (dockRef.current && dockRef.current.contains(node)) ||
        (menuRef.current && menuRef.current.contains(node))
      ) {
        return;
      }
      setDockOpen(false);
      setMoreEmojiOpen(false);
      setHoveredIdx(null);
      hoveredIdxRef.current = null;
    };
    window.addEventListener("pointerdown", handleOutside);
    return () => window.removeEventListener("pointerdown", handleOutside);
  }, [dockOpen]);

  const closeDock = () => {
    setDockOpen(false);
    setMoreEmojiOpen(false);
    setHoveredIdx(null);
    hoveredIdxRef.current = null;
  };

  const handleTranslate = async () => {
    if (!msg.content || translating) return;
    setTranslating(true);
    closeDock();
    try {
      const res = await callOrbitAi<{ translated?: string }>(
        "/api/ai/translate",
        { text: msg.content }
      );
      if (res?.translated) {
        setTranslatedText(res.translated);
      }
    } catch {
      setTranslatedText("Không thể dịch tin nhắn lúc này.");
    } finally {
      setTranslating(false);
    }
  };

  const computeEmojiIndexAtX = (clientX: number): number | null => {
    const dock = dockRef.current;
    if (!dock) return null;
    const rect = dock.getBoundingClientRect();
    if (clientX < rect.left - 18 || clientX > rect.right + 18) return null;
    const clamped = Math.max(rect.left, Math.min(rect.right - 1, clientX));
    const ratio = (clamped - rect.left) / Math.max(1, rect.width);
    const idx = Math.floor(ratio * QUICK_REACTIONS.length);
    return Math.max(0, Math.min(QUICK_REACTIONS.length - 1, idx));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (msg.is_unsent || msg.optimisticStatus) return;
    const target = e.target as HTMLElement;
    if (target.closest("audio") || target.closest("button") || target.closest("a")) {
      return;
    }

    startPointRef.current = { x: e.clientX, y: e.clientY };
    gestureModeRef.current = "idle";
    hapticFiredRef.current = false;
    swipeXRef.current = 0;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    clearLongPress();
    longPressTimerRef.current = setTimeout(() => {
      gestureModeRef.current = "react";
      setDockOpen(true);
      vibrate(18);
    }, LONG_PRESS_MS);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!startPointRef.current) return;
    const dx = e.clientX - startPointRef.current.x;
    const dy = e.clientY - startPointRef.current.y;

    if (gestureModeRef.current === "react") {
      const idx = computeEmojiIndexAtX(e.clientX);
      if (idx !== hoveredIdxRef.current) {
        hoveredIdxRef.current = idx;
        setHoveredIdx(idx);
        if (idx !== null) vibrate(8);
      }
      return;
    }

    if (Math.hypot(dx, dy) > 10) {
      clearLongPress();
    }

    const validDirection = isMine ? dx < -8 : dx > 8;
    if (
      gestureModeRef.current === "idle" &&
      validDirection &&
      Math.abs(dx) > Math.abs(dy) * 1.15
    ) {
      gestureModeRef.current = "swipe";
      setIsSwiping(true);
    }

    if (gestureModeRef.current === "swipe") {
      const clamped = isMine
        ? Math.max(-SWIPE_MAX, Math.min(0, dx * 0.72))
        : Math.min(SWIPE_MAX, Math.max(0, dx * 0.72));
      swipeXRef.current = clamped;
      setSwipeX(clamped);

      if (!hapticFiredRef.current && Math.abs(clamped) >= SWIPE_THRESHOLD) {
        hapticFiredRef.current = true;
        vibrate(14);
      }
    }
  };

  const finishGesture = (e: React.PointerEvent<HTMLDivElement>) => {
    clearLongPress();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    const mode = gestureModeRef.current;
    gestureModeRef.current = "idle";
    const startPt = startPointRef.current;
    startPointRef.current = null;

    if (mode === "react") {
      const picked = hoveredIdxRef.current;
      if (picked !== null) {
        onReact(msg, QUICK_REACTIONS[picked]);
        closeDock();
      }
      return;
    }

    if (mode === "swipe") {
      const reached = Math.abs(swipeXRef.current) >= SWIPE_THRESHOLD;
      setIsSwiping(false);
      setSwipeX(0);
      swipeXRef.current = 0;
      if (reached) {
        onReply(msg);
      }
      return;
    }

    // Double-tap ❤️ quick reaction (Messenger / Instagram feel)
    if (startPt && Math.hypot(e.clientX - startPt.x, e.clientY - startPt.y) < 10) {
      const now = e.timeStamp;
      if (now - lastTapRef.current < 320) {
        lastTapRef.current = 0;
        vibrate(15);
        onReact(msg, "❤️");
      } else {
        lastTapRef.current = now;
      }
    }
  };

  const reactionGroups = new Map<string, number>();
  for (const r of msg.reactions ?? []) {
    reactionGroups.set(r.emoji, (reactionGroups.get(r.emoji) ?? 0) + 1);
  }

  const swipeProgress = Math.min(1, Math.abs(swipeX) / SWIPE_THRESHOLD);
  const albumImages =
    msg.attachments && msg.attachments.length > 1 ? msg.attachments : [];
  const stickerId = !msg.is_unsent ? isStickerMessage(msg.content) : null;
  const isNudge = !msg.is_unsent && msg.content === "[nudge]";
  const contactMatch =
    !msg.is_unsent && msg.content
      ? msg.content.match(/^\[contact:([a-zA-Z0-9-]+):(.+)\]$/)
      : null;
  const isViewOncePhoto =
    !msg.is_unsent && Boolean(msg.view_once && msg.image_url);
  const hasViewedOnce = Boolean(
    currentUserId && msg.viewed_by?.includes(currentUserId)
  );
  const firstUrl =
    !msg.is_unsent && !stickerId && !isNudge && !contactMatch
      ? extractFirstUrl(msg.content)
      : null;
  const isCallCard =
    !msg.is_unsent &&
    (msg.content?.startsWith("📞 Cuộc gọi") ||
      msg.content?.startsWith("📹 Cuộc gọi"));
  const canTranslate =
    Boolean(msg.content?.trim()) &&
    !stickerId &&
    !isNudge &&
    !contactMatch &&
    !isCallCard;

  return (
    <div
      id={`msg-${msg.id}`}
      className={`group relative flex flex-col select-none rounded-2xl transition-colors ${
        highlighted ? "bg-cobalt-tint/60 py-1" : ""
      } ${msg.optimisticStatus === "sending" ? "opacity-70" : ""}`}
    >
      <div
        className={`relative flex items-end gap-2 ${
          isMine ? "justify-end" : "justify-start"
        }`}
      >
        {!isMine && swipeProgress > 0.1 && (
          <div
            className="pointer-events-none absolute top-1/2 left-1 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-cobalt-tint text-cobalt"
            style={{
              opacity: swipeProgress,
              transform: `translateY(-50%) scale(${0.65 + swipeProgress * 0.4})`,
            }}
          >
            ↩
          </div>
        )}

        {isMine && swipeProgress > 0.1 && (
          <div
            className="pointer-events-none absolute top-1/2 right-1 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-cobalt-tint text-cobalt"
            style={{
              opacity: swipeProgress,
              transform: `translateY(-50%) scale(${0.65 + swipeProgress * 0.4})`,
            }}
          >
            ↩
          </div>
        )}

        {!isMine && (
          <div className="w-7 shrink-0">
            {showSenderMeta ? (
              <Avatar src={senderAvatar} name={senderLabel} size="xs" />
            ) : null}
          </div>
        )}

        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishGesture}
          onPointerCancel={finishGesture}
          onContextMenu={(e) => {
            if (msg.is_unsent) return;
            e.preventDefault();
            setDockOpen(true);
          }}
          style={{
            transform: swipeX !== 0 ? `translateX(${swipeX}px)` : undefined,
            transition: isSwiping
              ? "none"
              : "transform 180ms cubic-bezier(0.22, 1, 0.36, 1)",
            touchAction: dockOpen ? "none" : "pan-y",
            WebkitTouchCallout: "none",
          }}
          className={`relative flex max-w-[82%] flex-col sm:max-w-[68%] ${
            isMine ? "items-end" : "items-start"
          }`}
        >
          {/* Facebook-style Floating Press & Slide Reaction Tray + Full Emoji Picker */}
          {dockOpen && !msg.is_unsent && (
            <div
              ref={dockRef}
              className={`porcelain-glass absolute -top-13 z-30 flex flex-col gap-1.5 rounded-3xl border border-line px-2 py-1.5 ${
                isMine ? "right-0 items-end" : "left-0 items-start"
              }`}
            >
              <div className="flex items-center gap-1">
                {QUICK_REACTIONS.map((emoji, idx) => {
                  const active = hoveredIdx === idx;
                  return (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        onReact(msg, emoji);
                        closeDock();
                      }}
                      className={`flex h-9 w-9 items-center justify-center rounded-full text-xl transition-transform duration-150 ${
                        active
                          ? "-translate-y-2.5 scale-135 bg-cobalt-tint"
                          : "hover:-translate-y-1 hover:scale-120"
                      }`}
                    >
                      {emoji}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setMoreEmojiOpen((prev) => !prev)}
                  title="Thêm biểu tượng cảm xúc"
                  aria-label="Mở thêm biểu tượng cảm xúc"
                  className={`flex h-8 w-8 items-center justify-center rounded-full border text-sm font-bold transition ${
                    moreEmojiOpen
                      ? "border-cobalt bg-cobalt text-white"
                      : "border-line bg-page text-cobalt hover:border-cobalt"
                  }`}
                >
                  +
                </button>
              </div>
              {moreEmojiOpen && (
                <div className="grid w-60 grid-cols-8 gap-1 border-t border-line pt-1.5">
                  {EXTRA_REACTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        onReact(msg, emoji);
                        closeDock();
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-full text-base transition hover:scale-125 hover:bg-cobalt-tint"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {showSenderMeta && isGroup && (
            <span className="mb-1 ml-2 text-[11px] font-medium text-muted">
              {senderLabel}
            </span>
          )}

          {repliedMsg && !msg.is_unsent && (
            <div className="mb-1 max-w-full truncate rounded-xl border border-line bg-page px-2.5 py-1 text-[11px] text-muted">
              ↩{" "}
              {repliedMsg.is_unsent
                ? "Tin nhắn đã thu hồi"
                : isStickerMessage(repliedMsg.content)
                  ? "Sticker Orbit"
                  : repliedMsg.content ||
                    (repliedMsg.audio_url
                      ? "Tin nhắn thoại"
                      : repliedMsg.file_name || "Hình ảnh")}
            </div>
          )}

          <div className="relative flex items-center gap-1.5">
            {isMine && !msg.is_unsent && !msg.optimisticStatus && (
              <div className="hidden items-center gap-0.5 md:group-hover:flex">
                <button
                  type="button"
                  onClick={() => onReply(msg)}
                  className="rounded-full p-1 text-xs text-muted hover:bg-bubble-in hover:text-ink"
                  title="Trả lời"
                >
                  ↩
                </button>
                <button
                  type="button"
                  onClick={() => setDockOpen((prev) => !prev)}
                  className="rounded-full p-1 text-xs text-muted hover:bg-bubble-in hover:text-ink"
                  title="Cảm xúc & Tùy chọn"
                >
                  ☺
                </button>
              </div>
            )}

            {msg.is_unsent ? (
              <div className="rounded-[20px] border border-line bg-page px-3.5 py-2 text-xs italic text-muted">
                Tin nhắn đã được thu hồi
              </div>
            ) : stickerId ? (
              <div className="flex flex-col items-end">
                <OrbitStickerView stickerId={stickerId} />
                <span className="mt-1 px-1 text-[10px] text-muted">
                  {formatShortTime(msg.created_at)}
                </span>
              </div>
            ) : isNudge ? (
              <div className="flex items-center gap-2.5 rounded-2xl border border-cobalt/25 bg-cobalt-tint px-3.5 py-2.5 text-ink">
                <span className="text-lg">👋</span>
                <div>
                  <p className="text-xs font-semibold text-cobalt">
                    {isMine
                      ? "Bạn đã gửi một cái huých!"
                      : `${senderLabel} đã huých bạn!`}
                  </p>
                  <p className="text-[10px] text-muted">
                    {formatShortTime(msg.created_at)}
                  </p>
                </div>
              </div>
            ) : contactMatch ? (
              <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-3.5 py-2.5 text-ink">
                <Avatar name={contactMatch[2]} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-stone-blue">
                    Danh thiếp Orbit
                  </p>
                  <p className="truncate text-xs font-bold text-ink">
                    {contactMatch[2]}
                  </p>
                  <p className="text-[10px] text-muted">
                    {formatShortTime(msg.created_at)}
                  </p>
                </div>
                {onOpenContact && contactMatch[1] !== currentUserId && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenContact(contactMatch[1], contactMatch[2]);
                    }}
                    className="shrink-0 rounded-full bg-cobalt px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-cobalt-hover"
                  >
                    Nhắn tin
                  </button>
                )}
              </div>
            ) : isCallCard ? (
              <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-3.5 py-2.5 text-ink">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-cobalt-tint text-base text-cobalt">
                  {msg.content.startsWith("📹") ? "📹" : "📞"}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ink">{msg.content}</p>
                  <p className="text-[10px] text-muted">
                    {formatShortTime(msg.created_at)}
                  </p>
                </div>
                {onCallBack && !isGroup && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCallBack(
                        msg.content.startsWith("📹") ? "video" : "audio"
                      );
                    }}
                    className="ml-1 shrink-0 rounded-full bg-cobalt px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-cobalt-hover"
                  >
                    Gọi lại
                  </button>
                )}
              </div>
            ) : (
              <div
                className={`rounded-[20px] px-3.5 py-2 text-sm leading-relaxed ${
                  isMine ? "bg-cobalt text-white" : "bg-bubble-in text-ink"
                }`}
              >
                {/* View-Once Photo Pill (#6) or Multi-Photo Album Grid / Single Image */}
                {isViewOncePhoto ? (
                  !isMine && hasViewedOnce ? (
                    <div className="mb-1 flex items-center gap-2 rounded-2xl border border-line bg-page/80 px-3 py-2 text-xs text-muted">
                      <span>👁️</span>
                      <span className="italic">Đã mở ảnh xem 1 lần</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenViewOnce?.(msg);
                      }}
                      className={`mb-1 flex items-center gap-2 rounded-2xl border px-3 py-2 text-left text-xs font-semibold transition ${
                        isMine
                          ? "border-white/30 bg-white/15 text-white hover:bg-white/25"
                          : "border-cobalt/35 bg-cobalt-tint text-cobalt hover:bg-cobalt hover:text-white"
                      }`}
                    >
                      <span>🔒</span>
                      <span>
                        {isMine
                          ? "Ảnh xem 1 lần (chạm xem lại)"
                          : "Ảnh xem 1 lần — Chạm để mở"}
                      </span>
                    </button>
                  )
                ) : albumImages.length > 1 ? (
                  <div
                    className={`mb-1.5 grid gap-1.5 ${
                      albumImages.length === 2
                        ? "grid-cols-2"
                        : albumImages.length === 3
                          ? "grid-cols-3"
                          : "grid-cols-2 sm:grid-cols-3"
                    }`}
                  >
                    {albumImages.map((url, idx) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={`${url}_${idx}`}
                        src={url}
                        alt={`Ảnh ${idx + 1}`}
                        draggable={false}
                        onClick={(e) => {
                          e.stopPropagation();
                          onImageClick(url);
                        }}
                        className="aspect-square w-full max-w-[130px] cursor-pointer rounded-xl object-cover"
                      />
                    ))}
                  </div>
                ) : msg.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={msg.image_url}
                    alt="Ảnh trong chat"
                    draggable={false}
                    onClick={(e) => {
                      e.stopPropagation();
                      onImageClick(msg.image_url);
                    }}
                    className="mb-1.5 max-h-64 max-w-full cursor-pointer rounded-2xl object-cover"
                  />
                ) : null}

                {/* Custom Waveform Voice Player (1x / 1.5x / 2x) */}
                {msg.audio_url && (
                  <div className="mb-1">
                    <VoicePlayer src={msg.audio_url} isMine={isMine} />
                  </div>
                )}

                {/* Document File Attachment */}
                {msg.file_url && (
                  <a
                    href={msg.file_url}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className={`mb-1.5 flex items-center gap-2.5 rounded-2xl border px-3 py-2 text-xs transition ${
                      isMine
                        ? "border-white/25 bg-white/10 text-white hover:bg-white/20"
                        : "border-line bg-surface text-ink hover:border-cobalt/40"
                    }`}
                  >
                    <span className="text-base">📎</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">
                        {msg.file_name || "Tệp đính kèm"}
                      </p>
                      {msg.file_size ? (
                        <p
                          className={`text-[10px] ${
                            isMine ? "text-white/75" : "text-muted"
                          }`}
                        >
                          {formatFileSize(msg.file_size)}
                        </p>
                      ) : null}
                    </div>
                  </a>
                )}

                {/* Shared Location Card */}
                {msg.location && (
                  <a
                    href={`https://www.google.com/maps?q=${msg.location.lat},${msg.location.lng}`}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className={`mb-1.5 flex items-center gap-2.5 rounded-2xl border px-3 py-2 text-xs transition ${
                      isMine
                        ? "border-white/25 bg-white/10 text-white hover:bg-white/20"
                        : "border-line bg-surface text-ink hover:border-cobalt/40"
                    }`}
                  >
                    <span className="text-base">📍</span>
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {msg.location.label || "Vị trí hiện tại"}
                      </p>
                      <p
                        className={`text-[10px] ${
                          isMine ? "text-white/75" : "text-muted"
                        }`}
                      >
                        Mở trên Google Maps ↗
                      </p>
                    </div>
                  </a>
                )}

                {msg.content && (
                  <p className="whitespace-pre-wrap break-words">
                    {msg.content}
                  </p>
                )}

                {/* Auto Link Preview Card */}
                {firstUrl && <LinkPreviewCard url={firstUrl} isMine={isMine} />}

                {/* Inline AI Translation Box (#1) */}
                {(translating || translatedText) && (
                  <div
                    className={`mt-1.5 rounded-xl border px-2.5 py-1.5 text-xs ${
                      isMine
                        ? "border-white/25 bg-white/10 text-white"
                        : "border-line bg-surface text-ink"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-semibold opacity-80">
                      <span>🌐 Bản dịch AI</span>
                      {!translating && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setTranslatedText(null);
                          }}
                          className="hover:opacity-100"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                    <p className="mt-0.5 whitespace-pre-wrap break-words">
                      {translating ? "Đang dịch..." : translatedText}
                    </p>
                  </div>
                )}

                <div
                  className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] ${
                    isMine ? "text-white/75" : "text-muted"
                  }`}
                >
                  {msg.edited_at && <span>Đã sửa</span>}
                  {msg.optimisticStatus === "sending" ? (
                    <span>Đang gửi...</span>
                  ) : (
                    <span>{formatShortTime(msg.created_at)}</span>
                  )}
                </div>
              </div>
            )}

            {!isMine && !msg.is_unsent && (
              <div className="hidden items-center gap-0.5 md:group-hover:flex">
                <button
                  type="button"
                  onClick={() => setDockOpen((prev) => !prev)}
                  className="rounded-full p-1 text-xs text-muted hover:bg-bubble-in hover:text-ink"
                  title="Cảm xúc & Tùy chọn"
                >
                  ☺
                </button>
                <button
                  type="button"
                  onClick={() => onReply(msg)}
                  className="rounded-full p-1 text-xs text-muted hover:bg-bubble-in hover:text-ink"
                  title="Trả lời"
                >
                  ↩
                </button>
              </div>
            )}
          </div>

          {/* Failed Optimistic Message Retry Button (Signal pattern) */}
          {msg.optimisticStatus === "failed" && onRetry && (
            <button
              type="button"
              onClick={() => onRetry(msg)}
              className="mt-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
              style={{
                borderColor: "var(--danger)",
                backgroundColor: "var(--danger-bg)",
                color: "var(--danger)",
              }}
            >
              ! Gửi thất bại — Bấm thử lại
            </button>
          )}

          {/* Long-Press Action Menu */}
          {dockOpen && !msg.is_unsent && (
            <div
              ref={menuRef}
              className="porcelain-glass mt-1.5 z-30 flex flex-wrap items-center gap-1 rounded-2xl border border-line p-1.5 text-[11px] font-semibold text-ink"
            >
              {msg.content && !stickerId && !isNudge && !contactMatch && (
                <button
                  type="button"
                  onClick={() => {
                    onCopy(msg);
                    closeDock();
                  }}
                  className="rounded-xl px-2.5 py-1 transition hover:bg-cobalt-tint hover:text-cobalt"
                >
                  Sao chép
                </button>
              )}
              {canTranslate && (
                <button
                  type="button"
                  onClick={() => void handleTranslate()}
                  className="rounded-xl px-2.5 py-1 transition hover:bg-cobalt-tint hover:text-cobalt"
                >
                  🌐 Dịch
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onForward(msg);
                  closeDock();
                }}
                className="rounded-xl px-2.5 py-1 transition hover:bg-cobalt-tint hover:text-cobalt"
              >
                Chuyển tiếp
              </button>
              <button
                type="button"
                onClick={() => {
                  onPin(msg);
                  closeDock();
                }}
                className="rounded-xl px-2.5 py-1 transition hover:bg-cobalt-tint hover:text-cobalt"
              >
                Ghim
              </button>
              {isMine && msg.content && !stickerId && (
                <button
                  type="button"
                  onClick={() => {
                    onEdit(msg);
                    closeDock();
                  }}
                  className="rounded-xl px-2.5 py-1 transition hover:bg-cobalt-tint hover:text-cobalt"
                >
                  Sửa
                </button>
              )}
              {isMine && (
                <button
                  type="button"
                  onClick={() => {
                    onUnsend(msg);
                    closeDock();
                  }}
                  className="rounded-xl px-2.5 py-1 transition"
                  style={{ color: "var(--danger)" }}
                >
                  Thu hồi
                </button>
              )}
            </div>
          )}

          {/* Reaction Badges */}
          {reactionGroups.size > 0 && !msg.is_unsent && (
            <div className="-mt-1.5 flex flex-wrap gap-1 px-1">
              {Array.from(reactionGroups.entries()).map(([emoji, count]) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => onReact(msg, emoji)}
                  className="rounded-full border border-line bg-surface px-1.5 py-0.5 text-[11px] text-ink transition hover:border-cobalt"
                >
                  {emoji} {count > 1 ? count : ""}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Seen Receipt Mini Avatars */}
      {seenBy.length > 0 && (
        <div
          className={`mt-1 flex items-center gap-1 px-1 ${
            isMine ? "justify-end" : "justify-start pl-9"
          }`}
          title={`Đã xem: ${seenBy.map((u) => u.name).join(", ")}`}
        >
          {seenBy.slice(0, 5).map((u) => (
            <div
              key={u.user_id}
              className="h-4 w-4 overflow-hidden rounded-full border border-line bg-cobalt-tint"
            >
              {u.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={u.avatar_url}
                  alt={u.name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="flex h-full w-full items-center justify-center text-[8px] font-bold text-cobalt">
                  {u.name.charAt(0).toUpperCase()}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
