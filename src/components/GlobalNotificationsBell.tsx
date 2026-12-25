"use client";

import Link from "next/link";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "@/components/ThemeProvider";
import { playClick } from "@/lib/sounds";
import { listGlobalActivities, type GlobalActivityItem } from "@/lib/v5";

interface NotifState {
  ownerId: string;
  items: GlobalActivityItem[];
  seenAt: string;
}

function getSeenKey(userId: string): string {
  return `kabanio-notif-seen-${userId}`;
}

function readSeenTimestamp(userId: string): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(getSeenKey(userId)) ?? "";
  } catch {
    return "";
  }
}

function writeSeenTimestamp(userId: string, iso: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(getSeenKey(userId), iso);
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export function GlobalNotificationsBell() {
  const { userId } = useTheme();
  const [open, setOpen] = useState(false);
  const [notifState, setNotifState] = useState<NotifState | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    void listGlobalActivities(userId, 20)
      .then((rows) => {
        if (cancelled) return;
        setNotifState({
          ownerId: userId,
          items: rows,
          seenAt: readSeenTimestamp(userId),
        });
      })
      .catch(() => {
        if (cancelled) return;
        setNotifState({
          ownerId: userId,
          items: [],
          seenAt: readSeenTimestamp(userId),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (
        containerRef.current &&
        e.target instanceof Node &&
        !containerRef.current.contains(e.target)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const loaded = Boolean(userId && notifState?.ownerId === userId);
  const items = useMemo(
    () => (loaded && notifState ? notifState.items : []),
    [loaded, notifState]
  );
  const seenAt = loaded && notifState ? notifState.seenAt : "";

  const unreadCount = useMemo(() => {
    if (!loaded || items.length === 0) return 0;
    const seenMs = seenAt ? Date.parse(seenAt) : 0;
    const threshold = Number.isFinite(seenMs) ? seenMs : 0;
    return items.filter((item) => {
      const ts = Date.parse(item.created_at);
      return Number.isFinite(ts) && ts > threshold;
    }).length;
  }, [items, loaded, seenAt]);

  if (!userId) return null;

  const handleToggle = () => {
    playClick();
    const nextOpen = !open;
    setOpen(nextOpen);

    if (!nextOpen) return;

    const latestMs = items.reduce(
      (max, it) => Math.max(max, Date.parse(it.created_at) || 0),
      Date.now()
    );
    const seenIso = new Date(latestMs).toISOString();
    writeSeenTimestamp(userId, seenIso);

    setNotifState((prev) =>
      prev && prev.ownerId === userId
        ? { ...prev, seenAt: seenIso }
        : { ownerId: userId, items, seenAt: seenIso }
    );

    void listGlobalActivities(userId, 20)
      .then((rows) => {
        const refreshedMs = rows.reduce(
          (max, it) => Math.max(max, Date.parse(it.created_at) || 0),
          latestMs
        );
        const refreshedIso = new Date(refreshedMs).toISOString();
        writeSeenTimestamp(userId, refreshedIso);
        setNotifState({
          ownerId: userId,
          items: rows,
          seenAt: refreshedIso,
        });
      })
      .catch(() => {
        // Keep currently loaded items on transient network error
      });
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        title="Thông báo toàn cục từ tất cả dự án"
        aria-label="Thông báo toàn cục từ tất cả dự án"
        aria-expanded={open}
        className="relative flex h-8 w-8 items-center justify-center rounded-full border border-gray-200 bg-white/70 text-sm transition hover:bg-white"
      >
        <span aria-hidden="true">🔔</span>
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-none text-white shadow-sm">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Thông báo toàn cục"
          className="glass-modal absolute right-0 z-[80] mt-2 max-h-[70vh] w-80 overflow-y-auto rounded-2xl border border-gray-200/80 bg-white/95 p-3 shadow-xl sm:w-96"
        >
          <div className="mb-2.5 flex items-center justify-between border-b border-gray-200/70 pb-2">
            <h3 className="text-sm font-semibold text-gray-900">
              Thông báo toàn cục
            </h3>
            <span className="text-[11px] text-gray-500">
              20 hoạt động mới nhất
            </span>
          </div>

          {!loaded ? (
            <p className="py-6 text-center text-xs text-gray-500">
              Đang tải thông báo...
            </p>
          ) : items.length === 0 ? (
            <p className="py-6 text-center text-xs text-gray-500">
              Chưa có hoạt động nào từ các dự án của bạn.
            </p>
          ) : (
            <ul className="space-y-2">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="rounded-xl border border-gray-200/60 bg-slate-50/70 p-2.5 text-xs transition hover:border-indigo-300/70"
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <Link
                      href={`/projects/${item.project_id}`}
                      onClick={() => setOpen(false)}
                      className="inline-flex max-w-[180px] items-center truncate rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      {item.project_name}
                    </Link>
                    <time
                      dateTime={item.created_at}
                      className="shrink-0 text-[10px] text-gray-500"
                    >
                      {new Date(item.created_at).toLocaleString("vi-VN")}
                    </time>
                  </div>
                  <p className="leading-relaxed text-gray-700">
                    <span className="font-semibold text-gray-900">
                      {item.actor_name}
                    </span>{" "}
                    {item.action}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export default GlobalNotificationsBell;
