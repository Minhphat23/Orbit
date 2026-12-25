"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  cancelScheduledMessage,
  createReminder,
  createScheduledMessage,
  deleteReminder,
} from "@/lib/chat";
import type { ChatReminder, ScheduledMessage } from "@/types/orbit";

function formatDateTimeVi(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
  });
}

export function ReminderModal({
  open,
  conversationId,
  userId,
  onClose,
  onCreated,
}: {
  open: boolean;
  conversationId: string;
  userId: string;
  onClose: () => void;
  onCreated: (r: ChatReminder) => void;
}) {
  const [title, setTitle] = useState("");
  const [remindAt, setRemindAt] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle || !remindAt) {
      setError("Vui lòng nhập nội dung nhắc hẹn và chọn thời gian.");
      return;
    }

    const parsedDate = new Date(remindAt);
    if (Number.isNaN(parsedDate.getTime())) {
      setError("Thời gian nhắc hẹn không hợp lệ.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const reminder = await createReminder(
        conversationId,
        userId,
        trimmedTitle,
        parsedDate.toISOString()
      );
      setTitle("");
      setRemindAt("");
      onCreated(reminder);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể tạo nhắc hẹn."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-line bg-surface p-5 text-ink">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <div>
            <h2 className="text-base font-bold text-ink">Tạo nhắc hẹn</h2>
            <p className="text-xs text-muted">
              Đặt lời nhắc chung cho cuộc trò chuyện
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition hover:bg-bubble-in hover:text-ink"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">
              Nội dung nhắc hẹn
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: 8h tối nay đi ăn"
              className="w-full rounded-2xl border border-line bg-page px-3.5 py-2.5 text-sm text-ink placeholder:text-muted focus:border-cobalt focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">
              Thời gian nhắc
            </label>
            <input
              type="datetime-local"
              value={remindAt}
              onChange={(e) => setRemindAt(e.target.value)}
              className="w-full rounded-2xl border border-line bg-page px-3.5 py-2.5 text-sm text-ink focus:border-cobalt focus:outline-none"
            />
          </div>

          {error ? (
            <p
              className="rounded-xl px-3 py-2 text-xs font-medium"
              style={{
                color: "var(--danger)",
                backgroundColor: "var(--danger-bg)",
              }}
            >
              {error}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-line bg-bubble-in px-4 py-2 text-xs font-semibold text-ink transition hover:bg-page"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-cobalt px-4 py-2 text-xs font-semibold text-white transition hover:bg-cobalt-hover disabled:opacity-60"
            >
              {submitting ? "Đang lưu..." : "Tạo nhắc hẹn"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function ReminderBanner({
  reminders,
  onDelete,
}: {
  reminders: ChatReminder[];
  onDelete: (id: string) => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const nearest = useMemo(() => {
    if (reminders.length === 0) return null;
    const sorted = [...reminders].sort(
      (a, b) =>
        new Date(a.remind_at).getTime() - new Date(b.remind_at).getTime()
    );
    return (
      sorted.find((r) => new Date(r.remind_at).getTime() >= now) ?? sorted[0]
    );
  }, [reminders, now]);

  if (!nearest) return null;

  const handleDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await deleteReminder(nearest.id);
      onDelete(nearest.id);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex items-center justify-between gap-2 border-b border-line bg-cobalt-tint/45 px-4 py-1.5 text-xs text-ink">
      <p className="min-w-0 flex-1 truncate font-medium text-ink">
        <span className="font-semibold text-cobalt">⏰ Nhắc hẹn:</span>{" "}
        {nearest.title} · {formatDateTimeVi(nearest.remind_at)}
      </p>
      <button
        type="button"
        disabled={deleting}
        onClick={handleDelete}
        aria-label="Xóa nhắc hẹn"
        title="Xóa nhắc hẹn"
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-surface hover:text-ink disabled:opacity-50"
      >
        ✕
      </button>
    </div>
  );
}

export function ScheduleMessageModal({
  open,
  conversationId,
  userId,
  senderName,
  scheduledList,
  onClose,
  onChanged,
}: {
  open: boolean;
  conversationId: string;
  userId: string;
  senderName: string;
  scheduledList: ScheduledMessage[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const [content, setContent] = useState("");
  const [sendAt, setSendAt] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedContent = content.trim();
    if (!trimmedContent || !sendAt) {
      setError("Vui lòng nhập nội dung tin nhắn và chọn thời gian gửi.");
      return;
    }

    const parsedDate = new Date(sendAt);
    if (Number.isNaN(parsedDate.getTime())) {
      setError("Thời gian hẹn gửi không hợp lệ.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await createScheduledMessage({
        conversationId,
        senderId: userId,
        senderName,
        content: trimmedContent,
        sendAtIso: parsedDate.toISOString(),
      });
      setContent("");
      setSendAt("");
      onChanged();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể hẹn giờ gửi tin nhắn."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (id: string) => {
    if (cancellingId) return;
    setCancellingId(id);
    setError(null);
    try {
      await cancelScheduledMessage(id);
      onChanged();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể hủy tin nhắn đã hẹn."
      );
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-line bg-surface p-5 text-ink">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <div>
            <h2 className="text-base font-bold text-ink">Hẹn giờ gửi tin</h2>
            <p className="text-xs text-muted">
              Soạn trước tin nhắn để tự động gửi đúng giờ
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition hover:bg-bubble-in hover:text-ink"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleCreate} className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">
              Nội dung tin nhắn
            </label>
            <textarea
              rows={3}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Nhập nội dung muốn gửi..."
              className="w-full resize-none rounded-2xl border border-line bg-page px-3.5 py-2.5 text-sm text-ink placeholder:text-muted focus:border-cobalt focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">
              Thời gian gửi
            </label>
            <input
              type="datetime-local"
              value={sendAt}
              onChange={(e) => setSendAt(e.target.value)}
              className="w-full rounded-2xl border border-line bg-page px-3.5 py-2.5 text-sm text-ink focus:border-cobalt focus:outline-none"
            />
          </div>

          {error ? (
            <p
              className="rounded-xl px-3 py-2 text-xs font-medium"
              style={{
                color: "var(--danger)",
                backgroundColor: "var(--danger-bg)",
              }}
            >
              {error}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-line bg-bubble-in px-4 py-2 text-xs font-semibold text-ink transition hover:bg-page"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-cobalt px-4 py-2 text-xs font-semibold text-white transition hover:bg-cobalt-hover disabled:opacity-60"
            >
              {submitting ? "Đang hẹn..." : "Hẹn giờ gửi"}
            </button>
          </div>
        </form>

        <div className="mt-4 border-t border-line pt-3">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-ink">
              Tin nhắn đang chờ gửi ({scheduledList.length})
            </h3>
          </div>

          {scheduledList.length === 0 ? (
            <p className="rounded-2xl border border-line bg-page px-3 py-2.5 text-xs text-muted">
              Chưa có tin nhắn nào được hẹn giờ.
            </p>
          ) : (
            <div className="max-h-44 space-y-2 overflow-y-auto pr-1">
              {scheduledList.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-2 rounded-2xl border border-line bg-page px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-ink">
                      {item.content}
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-cobalt">
                      Gửi lúc {formatDateTimeVi(item.send_at)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={cancellingId === item.id}
                    onClick={() => handleCancel(item.id)}
                    className="shrink-0 rounded-xl border border-line bg-bubble-in px-2.5 py-1 text-[11px] font-semibold text-ink transition hover:bg-cobalt-tint hover:text-cobalt disabled:opacity-60"
                  >
                    {cancellingId === item.id ? "Đang hủy..." : "Hủy"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
