"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Avatar } from "@/components/Avatar";
import { useOrbit } from "@/components/ThemeProvider";
import {
  getConversationAvatar,
  getConversationTitle,
  listMyConversations,
} from "@/lib/chat";
import { playClickSound } from "@/lib/sounds";
import type { ConversationWithDetails } from "@/types/orbit";

export function FloatingChatBubbles() {
  const pathname = usePathname();
  const router = useRouter();
  const { userId } = useOrbit();

  const [convs, setConvs] = useState<ConversationWithDetails[]>([]);
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  const dragRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;

    const load = async () => {
      try {
        const list = await listMyConversations(userId);
        if (active) setConvs(list.slice(0, 5));
      } catch {
        // ignore bubble load errors
      }
    };

    void load();
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 15000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [userId, pathname]);

  if (!userId || hidden || convs.length === 0) return null;

  const topConv = convs[0];
  const topTitle = getConversationTitle(topConv, userId);
  const topAvatar = getConversationAvatar(topConv, userId);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
      moved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 6) {
      dragRef.current.moved = true;
    }
    if (dragRef.current.moved) {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const nx = Math.max(10, Math.min(vw - 62, dragRef.current.originX + dx));
      const ny = Math.max(70, Math.min(vh - 140, dragRef.current.originY + dy));
      setPos({ x: nx, y: ny });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    const wasMoved = dragRef.current?.moved ?? false;
    dragRef.current = null;

    if (wasMoved && pos) {
      // Snap cleanly to left or right edge like Messenger Chat Head
      const vw = window.innerWidth;
      const snappedX = pos.x + 26 < vw / 2 ? 12 : vw - 64;
      setPos({ x: snappedX, y: pos.y });
      return;
    }

    playClickSound();
    setOpen((prev) => !prev);
  };

  const stylePos: React.CSSProperties = pos
    ? { left: `${pos.x}px`, top: `${pos.y}px` }
    : { right: "12px", bottom: "136px" };

  return (
    <>
      {/* Draggable Floating Chat Head */}
      <div
        style={stylePos}
        className="fixed z-40 flex flex-col items-end gap-2 touch-none"
      >
        {open && (
          <div className="porcelain-glass w-64 overflow-hidden rounded-3xl border border-line p-2.5 text-ink">
            <div className="mb-2 flex items-center justify-between px-2">
              <span className="text-xs font-bold text-ink">
                Chuyển nhanh đoạn chat
              </span>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setHidden(true);
                }}
                className="text-[11px] font-medium text-muted hover:text-ink"
                title="Ẩn bong bóng"
              >
                Ẩn
              </button>
            </div>
            <div className="space-y-1">
              {convs.map((c) => {
                const title = getConversationTitle(c, userId);
                const avatar = getConversationAvatar(c, userId);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      router.push(`/chat?c=${c.id}`);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-2xl px-2 py-2 text-left transition hover:bg-cobalt-tint"
                  >
                    <Avatar
                      src={avatar}
                      name={title}
                      size="sm"
                      online={!c.is_group}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-ink">
                        {title}
                      </p>
                      <p className="truncate text-[11px] text-muted">
                        {c.last_message_text || "Mở đoạn chat"}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <button
          type="button"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          aria-label="Bong bóng chat nhanh"
          className="relative flex h-13 w-13 items-center justify-center rounded-full border-2 border-cobalt bg-surface p-0.5 transition-transform active:scale-95"
        >
          <Avatar src={topAvatar} name={topTitle} size="md" />
          <span className="absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-cobalt px-1 text-[10px] font-bold text-white">
            {convs.length}
          </span>
        </button>
      </div>
    </>
  );
}
