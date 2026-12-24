"use client";

import React, { useState } from "react";

export interface TaskAiReviewProps {
  taskTitle: string;
  taskDescription: string;
}

export const TaskAiReview: React.FC<TaskAiReviewProps> = ({
  taskTitle,
  taskDescription,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [submissionText, setSubmissionText] = useState("");
  const [review, setReview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleReview = async () => {
    const trimmed = submissionText.trim();
    if (!trimmed) {
      setError("Vui lòng dán nội dung bản nháp hoặc tóm tắt bài nộp.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/ai/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskTitle,
          taskDescription,
          submissionText: trimmed,
        }),
      });

      const data = (await res.json()) as {
        review?: string;
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || "Không thể chấm thử bài nộp.");
      }

      setReview(data.review ?? "");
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
    <div className="rounded-xl border border-indigo-200/70 bg-indigo-50/40 p-3.5">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between text-left text-sm font-semibold text-gray-900"
      >
        <span>🔍 AI chấm thử bài nộp</span>
        <span className="text-xs font-medium text-indigo-600">
          {expanded ? "Thu gọn ▲" : "Mở rộng ▼"}
        </span>
      </button>

      {expanded && (
        <div className="mt-3 space-y-3">
          <p className="text-xs text-gray-600">
            Dán bản nháp nội dung, đoạn báo cáo hoặc tóm tắt kết quả làm việc để
            AI nhận xét và góp ý trước khi nộp chính thức.
          </p>

          <textarea
            rows={4}
            value={submissionText}
            onChange={(e) => setSubmissionText(e.target.value)}
            disabled={loading}
            placeholder="Dán nội dung bản nháp bài nộp hoặc tóm tắt báo cáo tại đây..."
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60"
          />

          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={handleReview}
              disabled={loading}
              className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {loading ? "Đang chấm thử..." : "Chấm thử ngay"}
            </button>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          {review && (
            <div className="rounded-lg border border-indigo-200 bg-white p-3 text-sm text-gray-800">
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-indigo-600">
                Nhận xét từ AI
              </div>
              <div className="whitespace-pre-wrap leading-relaxed">{review}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default TaskAiReview;
