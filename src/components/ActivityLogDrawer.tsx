"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { listProjectActivities } from "@/lib/activity";
import { supabase } from "@/lib/supabase";
import type { ActivityLog } from "@/types/database";

export interface ActivityLogDrawerProps {
  projectId: string;
}

export const ActivityLogDrawer: React.FC<ActivityLogDrawerProps> = ({
  projectId,
}) => {
  const [open, setOpen] = useState(false);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loadedProjectId, setLoadedProjectId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const openRef = useRef(open);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const loading = loadedProjectId !== projectId;

  const loadActivities = useCallback(async () => {
    setError(null);
    try {
      const data = await listProjectActivities(projectId);
      setLogs(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể tải nhật ký hoạt động."
      );
    } finally {
      setLoadedProjectId(projectId);
    }
  }, [projectId]);

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      try {
        const data = await listProjectActivities(projectId);
        if (cancelled) return;
        setLogs(data);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : "Không thể tải nhật ký hoạt động."
        );
      } finally {
        if (!cancelled) {
          setLoadedProjectId(projectId);
        }
      }
    };

    void init();

    const channel = supabase
      .channel(`activity-logs-${projectId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "activity_logs",
          filter: `project_id=eq.${projectId}`,
        },
        (payload) => {
          const newLog = payload.new as ActivityLog | undefined;
          if (!newLog?.id) return;

          setLogs((prev) => {
            if (prev.some((item) => item.id === newLog.id)) return prev;
            return [newLog, ...prev];
          });

          if (!openRef.current) {
            setUnreadCount((count) => count + 1);
          }
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [projectId]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  const handleOpen = () => {
    setOpen(true);
    setUnreadCount(0);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="glass-surface relative inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-gray-800 transition hover:opacity-90"
        aria-label="Mở nhật ký hoạt động"
      >
        <span>🔔 Nhật ký</span>
        {unreadCount > 0 && (
          <span className="inline-flex min-w-4.5 items-center justify-center rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="activity-log-drawer-title"
        >
          <aside className="glass-surface flex h-full w-full max-w-md flex-col border-l border-white/20 p-5">
            <div className="mb-4 flex items-center justify-between gap-3 border-b border-gray-200/70 pb-3">
              <div>
                <h2
                  id="activity-log-drawer-title"
                  className="text-base font-semibold text-gray-900"
                >
                  🔔 Nhật ký hoạt động
                </h2>
                <p className="text-xs text-gray-500">
                  Cập nhật theo thời gian thực trong dự án
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng nhật ký"
                className="rounded-lg px-2 py-1 text-sm text-gray-500 transition hover:bg-black/5 hover:text-gray-800"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto pr-1">
              {loading ? (
                <div className="py-10 text-center text-sm text-gray-500">
                  Đang tải nhật ký hoạt động...
                </div>
              ) : error ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-4 text-center text-xs text-rose-700">
                  <p>{error}</p>
                  <button
                    type="button"
                    onClick={() => void loadActivities()}
                    className="mt-2 rounded-lg bg-rose-600 px-3 py-1 font-medium text-white transition hover:bg-rose-700"
                  >
                    Thử lại
                  </button>
                </div>
              ) : logs.length === 0 ? (
                <div className="py-10 text-center text-sm text-gray-500">
                  Chưa có hoạt động nào được ghi nhận.
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {logs.map((log) => (
                    <li
                      key={log.id}
                      className="rounded-xl border border-gray-200/70 p-3 text-sm"
                    >
                      <p className="text-gray-800">
                        <span className="font-semibold text-gray-900">
                          {log.actor_name}
                        </span>{" "}
                        <span>{log.action}</span>
                      </p>
                      <time
                        dateTime={log.created_at}
                        className="mt-1 block text-[11px] text-gray-500"
                      >
                        {new Date(log.created_at).toLocaleString("vi-VN")}
                      </time>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
};

export default ActivityLogDrawer;
