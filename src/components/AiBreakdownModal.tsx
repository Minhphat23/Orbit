"use client";

import React, { useState } from "react";
import { PriorityBadge } from "@/components/StatusBadge";
import { supabase } from "@/lib/supabase";
import { TaskPriority } from "@/types/database";

export interface AiBreakdownModalProps {
  projectId: string;
  projectName: string;
  description: string;
  deadline: string | null;
  onClose: () => void;
  onCreated: () => void;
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

export const AiBreakdownModal: React.FC<AiBreakdownModalProps> = ({
  projectId,
  projectName,
  description,
  deadline,
  onClose,
  onCreated,
}) => {
  const [promptDescription, setPromptDescription] = useState(description);
  const [suggestions, setSuggestions] = useState<SuggestedTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const busy = loading || saving;
  const selectedTasks = suggestions.filter((task) => task.selected);

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/ai/breakdown", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectName,
          description: promptDescription,
          deadline,
        }),
      });

      const data = (await res.json()) as {
        tasks?: Omit<SuggestedTask, "selected">[];
        error?: string;
      };

      if (!res.ok) {
        throw new Error(
          data.error || "Không thể tạo danh sách công việc bằng AI."
        );
      }

      const items = (data.tasks ?? []).map((task) => ({
        ...task,
        selected: true,
      }));

      if (items.length === 0) {
        setError("AI chưa gợi ý được công việc nào. Vui lòng thử lại.");
      }
      setSuggestions(items);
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

  const handleSaveSelected = async () => {
    if (selectedTasks.length === 0 || busy) return;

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
      setError(insertError.message || "Không thể lưu công việc vào dự án.");
      return;
    }

    onCreated();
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
      aria-labelledby="ai-breakdown-title"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2
              id="ai-breakdown-title"
              className="text-lg font-semibold text-gray-900"
            >
              ✨ AI chia việc tự động
            </h2>
            <p className="text-xs text-gray-500">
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

        {error && (
          <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </div>
        )}

        <div className="space-y-4">
          <div>
            <label
              htmlFor="ai-breakdown-description"
              className="mb-1 block text-sm font-medium text-gray-700"
            >
              Mô tả / ghi chú để AI chia nhỏ công việc
            </label>
            <textarea
              id="ai-breakdown-description"
              rows={3}
              value={promptDescription}
              onChange={(e) => setPromptDescription(e.target.value)}
              placeholder="Nhập mô tả hoặc yêu cầu cụ thể cho dự án..."
              disabled={busy}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-gray-50"
            />
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-xs text-gray-500">
                Hạn dự án: {formatDate(deadline)}
              </span>
              <button
                type="button"
                onClick={handleGenerate}
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {loading
                  ? "Đang phân tích..."
                  : suggestions.length > 0
                    ? "Gợi ý lại"
                    : "✨ Tạo danh sách gợi ý"}
              </button>
            </div>
          </div>

          {loading && (
            <div className="flex items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/50 px-4 py-3 text-sm text-indigo-700">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
              <span>AI đang chia nhỏ dự án thành các công việc cụ thể...</span>
            </div>
          )}

          {suggestions.length > 0 && !loading && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>
                  Đã chọn {selectedTasks.length}/{suggestions.length} công việc
                </span>
              </div>

              <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {suggestions.map((task, idx) => (
                  <li
                    key={`${task.title}-${idx}`}
                    className={`rounded-xl border p-3 transition ${
                      task.selected
                        ? "border-indigo-200 bg-indigo-50/30"
                        : "border-gray-200 bg-gray-50/50 opacity-70"
                    }`}
                  >
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        checked={task.selected}
                        onChange={() => toggleTask(idx)}
                        disabled={busy}
                        className="mt-1 h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-gray-900">
                            {task.title}
                          </span>
                          <div className="flex items-center gap-2">
                            <PriorityBadge priority={task.priority} />
                            <span className="text-xs text-gray-500">
                              Hạn: {formatDate(task.due_date)}
                            </span>
                          </div>
                        </div>
                        {task.description && (
                          <p className="text-xs text-gray-600">
                            {task.description}
                          </p>
                        )}
                      </div>
                    </label>
                  </li>
                ))}
              </ul>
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
            <button
              type="button"
              onClick={handleSaveSelected}
              disabled={busy || selectedTasks.length === 0}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? "Đang lưu..." : "Lưu các việc đã chọn vào dự án"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
