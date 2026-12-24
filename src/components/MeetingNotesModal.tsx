"use client";

import React, { useState } from "react";
import { PriorityBadge } from "@/components/StatusBadge";
import { supabase } from "@/lib/supabase";
import { TaskPriority } from "@/types/database";

export interface MeetingNotesModalProps {
  projectId: string;
  projectName: string;
  deadline: string | null;
  canManage: boolean;
  onClose: () => void;
  onTasksCreated: () => void;
}

interface SuggestedTask {
  title: string;
  description: string;
  priority: TaskPriority;
  due_date: string | null;
  selected: boolean;
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return "Không có hạn";
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr.slice(0, 10);
  return parsed.toLocaleDateString("vi-VN");
}

export const MeetingNotesModal: React.FC<MeetingNotesModalProps> = ({
  projectId,
  projectName,
  deadline,
  canManage,
  onClose,
  onTasksCreated,
}) => {
  const [notes, setNotes] = useState("");
  const [summary, setSummary] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<SuggestedTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const busy = loading || saving;
  const selectedTasks = suggestions.filter((task) => task.selected);

  const handleAnalyze = async () => {
    const trimmedNotes = notes.trim();
    if (!trimmedNotes) {
      setError("Vui lòng dán ghi chú cuộc họp trước khi phân tích.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/ai/meeting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectName,
          notes: trimmedNotes,
          deadline,
        }),
      });

      const data = (await res.json()) as {
        summary?: string;
        tasks?: Omit<SuggestedTask, "selected">[];
        error?: string;
      };

      if (!res.ok) {
        throw new Error(
          data.error || "Không thể tóm tắt ghi chú cuộc họp bằng AI."
        );
      }

      const items = (data.tasks ?? []).map((task) => ({
        ...task,
        selected: true,
      }));

      setSummary(data.summary?.trim() || null);
      setSuggestions(items);

      if (!data.summary?.trim() && items.length === 0) {
        setError("AI chưa trích xuất được nội dung nào. Vui lòng thử lại.");
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể kết nối tới dịch vụ AI."
      );
    } finally {
      setLoading(false);
    }
  };

  const toggleTask = (index: number) => {
    setSuggestions((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, selected: !item.selected } : item
      )
    );
  };

  const handleAddSelected = async () => {
    if (!canManage || selectedTasks.length === 0 || busy) return;

    setSaving(true);
    setError(null);

    const payload = selectedTasks.map((task) => ({
      project_id: projectId,
      title: task.title,
      description: task.description,
      status: "todo" as const,
      priority: task.priority,
      assignee_id: null,
      due_date: task.due_date,
    }));

    const { error: insertError } = await supabase.from("tasks").insert(payload);

    setSaving(false);

    if (insertError) {
      setError(
        insertError.message || "Không thể thêm các công việc vào bảng."
      );
      return;
    }

    onTasksCreated();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="meeting-notes-title"
    >
      <div className="glass-modal max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-gray-200 bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2
              id="meeting-notes-title"
              className="text-lg font-semibold text-gray-900"
            >
              📝 Tóm tắt họp nhóm &amp; tách việc AI
            </h2>
            <p className="text-sm text-gray-500">
              Dự án: <span className="font-medium text-gray-700">{projectName}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 disabled:opacity-50"
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label
              htmlFor="meeting-notes-input"
              className="mb-1 block text-sm font-medium text-gray-700"
            >
              Ghi chú cuộc họp (tin nhắn rời rạc, biên bản nháp...)
            </label>
            <textarea
              id="meeting-notes-input"
              rows={5}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={busy}
              placeholder="Ví dụ: Nam làm slide mở đầu trước thứ 5, Linh tổng hợp số liệu khảo sát, cuối tuần họp chốt báo cáo..."
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-gray-500">
              Hạn dự án: {formatDate(deadline)}
            </span>
            <button
              type="button"
              onClick={handleAnalyze}
              disabled={busy}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {loading ? "Đang phân tích..." : "✨ Tóm tắt & tách việc"}
            </button>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </div>
          )}

          {summary && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3.5">
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-indigo-700">
                Tóm tắt cuộc họp
              </h3>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-800">
                {summary}
              </p>
            </div>
          )}

          {suggestions.length > 0 && (
            <div className="space-y-3 border-t border-gray-200 pt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-gray-900">
                  Công việc đề xuất ({selectedTasks.length}/{suggestions.length} đã chọn)
                </h3>
              </div>

              <div className="space-y-2">
                {suggestions.map((task, idx) => (
                  <label
                    key={`${task.title}-${idx}`}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${
                      task.selected
                        ? "border-indigo-200 bg-indigo-50/40"
                        : "border-gray-200 bg-gray-50/60 opacity-70"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={task.selected}
                      onChange={() => toggleTask(idx)}
                      disabled={busy}
                      className="mt-1 h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-gray-900">
                          {task.title}
                        </span>
                        <PriorityBadge priority={task.priority} />
                        <span className="text-xs text-gray-500">
                          📅 {formatDate(task.due_date)}
                        </span>
                      </div>
                      {task.description && (
                        <p className="mt-1 text-xs text-gray-600">
                          {task.description}
                        </p>
                      )}
                    </div>
                  </label>
                ))}
              </div>

              {!canManage && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Bạn đang ở vai trò thành viên nên chỉ có thể xem tóm tắt. Chỉ
                  nhóm trưởng hoặc phó nhóm mới có quyền thêm việc hàng loạt vào
                  bảng.
                </p>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Đóng
            </button>
            {canManage && suggestions.length > 0 && (
              <button
                type="button"
                onClick={handleAddSelected}
                disabled={busy || selectedTasks.length === 0}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {saving
                  ? "Đang thêm..."
                  : `Thêm các việc đã chọn vào bảng (${selectedTasks.length})`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default MeetingNotesModal;
