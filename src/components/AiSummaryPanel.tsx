"use client";

import React, { useState } from "react";
import { Task } from "@/types/database";

export interface AiSummaryPanelProps {
  projectName: string;
  deadline: string | null;
  tasks: Task[];
}

export const AiSummaryPanel: React.FC<AiSummaryPanelProps> = ({
  projectName,
  deadline,
  tasks,
}) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const handleFetchSummary = async () => {
    setOpen(true);
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/ai/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectName,
          deadline,
          tasks: tasks.map(({ title, status, priority, due_date }) => ({
            title,
            status,
            priority,
            due_date,
          })),
        }),
      });

      const data = (await res.json()) as { summary?: string; error?: string };

      if (!res.ok) {
        throw new Error(
          data.error || "Không thể tạo báo cáo tiến độ bằng AI."
        );
      }

      setSummary(data.summary?.trim() || "Không có nội dung báo cáo.");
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

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-gray-900">
            ✨ Trợ lý báo cáo tiến độ AI
          </h2>
          <p className="text-xs text-gray-500">
            Phân tích tỷ lệ hoàn thành, việc sắp đến hạn và ưu tiên cần làm ngay.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleFetchSummary}
            disabled={loading}
            className="rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-1.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
          >
            {loading
              ? "Đang tạo..."
              : open && summary
                ? "Làm mới"
                : "AI báo cáo tiến độ"}
          </button>

          {open && (
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={loading}
              className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
            >
              Thu gọn
            </button>
          )}
        </div>
      </div>

      {open && (
        <div className="mt-4 border-t border-gray-100 pt-4">
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-indigo-700">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
              <span>AI đang tổng hợp báo cáo tiến độ...</span>
            </div>
          ) : error ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </div>
          ) : (
            <div className="whitespace-pre-wrap rounded-xl border border-indigo-100 bg-indigo-50/40 p-4 text-sm leading-relaxed text-gray-800">
              {summary}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
