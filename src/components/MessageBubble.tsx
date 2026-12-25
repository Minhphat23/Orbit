"use client";

import React, { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { QUICK_REACTIONS } from "@/lib/chat";
import { formatFileSize } from "@/lib/media";
import type { Message } from "@/types/orbit";

export interface SeenUser {
  user_id: string;
  name: string;
  avatar_url?: string;
}

interface MessageBubbleProps {
  msg: Message;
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
  onCopy: (msg: Message) => void;
  onForward: (msg: Message) => void;
  onPin: (msg: Message) => void;
  onEdit: (msg: Message) => void;
  onUnsend: (msg: Message) => void;
}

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
      // ignore unsupported vibration
    }
  }
}

export function MessageBubble({
  msg,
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
  onCopy,
  onForward,
  onPin,
  onEdit,
  onUnsend,
}: MessageBubbleProps) {
  const [swipeX, setSwipeX] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const [dockOpen, setDockOpen] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const dockRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startPointRef = useRef<{ x: number; y: number } | null>(null);
  const gestureModeRef = useRef<"idle" | "swipe" | "react">("idle");
  const hapticFiredRef = useRef(false);
  const swipeXRef = useRef(0);
  const hoveredIdxRef = useRef<number | null>(null);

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
      setHoveredIdx(null);
      hoveredIdxRef.current = null;
    };
    window.addEventListener("pointerdown", handleOutside);
    return () => window.removeEventListener("pointerdown", handleOutside);
  }, [dockOpen]);

  const closeDock = () => {
    setDockOpen(false);
    setHoveredIdx(null);
    hoveredIdxRef.current = null;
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
    if (msg.is_unsent) return;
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

    // Others: Left -> Right (dx > 0) | Mine: Right -> Left (dx < 0)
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
    }
  };

  const reactionGroups = new Map<string, number>();
  for (const r of msg.reactions ?? []) {
    reactionGroups.set(r.emoji, (reactionGroups.get(r.emoji) ?? 0) + 1);
  }

  const swipeProgress = Math.min(1, Math.abs(swipeX) / SWIPE_THRESHOLD);
  const albumImages =
    msg.attachments && msg.attachments.length > 1 ? msg.attachments : [];

  return (
    <div
      id={`msg-${msg.id}`}
      className={`group relative flex flex-col select-none rounded-2xl transition-colors ${
        highlighted ? "bg-cobalt-tint/60 py-1" : ""
      }`}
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
          {/* Facebook-style Floating Press & Slide Reaction Tray */}
          {dockOpen && !msg.is_unsent && (
            <div
              ref={dockRef}
              className={`porcelain-glass absolute -top-13 z-30 flex items-center gap-1 rounded-full border border-line px-2 py-1.5 ${
                isMine ? "right-0" : "left-0"
              }`}
            >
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
                : repliedMsg.content ||
                  (repliedMsg.audio_url
                    ? "Tin nhắn thoại"
                    : repliedMsg.file_name || "Hình ảnh")}
            </div>
          )}

          <div className="relative flex items-center gap-1.5">
            {isMine && !msg.is_unsent && (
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
            ) : (
              <div
                className={`rounded-[20px] px-3.5 py-2 text-sm leading-relaxed ${
                  isMine ? "bg-cobalt text-white" : "bg-bubble-in text-ink"
                }`}
              >
                {/* Multi-Photo Album Grid (2-6 photos) */}
                {albumImages.length > 1 ? (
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

                {/* Voice Message */}
                {msg.audio_url && (
                  <audio
                    controls
                    src={msg.audio_url}
                    onClick={(e) => e.stopPropagation()}
                    className="mb-1 h-9 w-[210px] max-w-full"
                  />
                )}

                {/* Document File Attachment Card */}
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

                <div
                  className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] ${
                    isMine ? "text-white/75" : "text-muted"
                  }`}
                >
                  {msg.edited_at && <span>Đã sửa</span>}
                  <span>{formatShortTime(msg.created_at)}</span>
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

          {/* Long-Press Action Menu (Copy, Forward, Pin, Edit, Unsend) */}
          {dockOpen && !msg.is_unsent && (
            <div
              ref={menuRef}
              className="porcelain-glass mt-1.5 z-30 flex flex-wrap items-center gap-1 rounded-2xl border border-line p-1.5 text-[11px] font-semibold text-ink"
            >
              {msg.content && (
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
              {isMine && msg.content && (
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
