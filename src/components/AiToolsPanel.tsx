"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { Project, Task } from "@/types/database";

export interface AiToolsPanelProps {
  project: Project;
  tasks: Task[];
  memberNames: string[];
}

type AiToolTab = "defense" | "slides" | "proofread";

const TABS: Array<{ id: AiToolTab; label: string }> = [
  { id: "defense", label: "🎓 Giảng viên phản biện" },
  { id: "slides", label: "🖼️ Dàn ý Slide & Kịch bản" },
  { id: "proofread", label: "✍️ Đếm từ & Soát lỗi báo cáo" },
];

export const AiToolsPanel: React.FC<AiToolsPanelProps> = ({
  project,
  tasks,
  memberNames,
}) => {
  const [activeTab, setActiveTab] = useState<AiToolTab>("defense");
  const [defenseDraft, setDefenseDraft] = useState<string | null>(null);
  const [reportText, setReportText] = useState("");

  const [loadingTab, setLoadingTab] = useState<AiToolTab | null>(null);
  const [results, setResults] = useState<Partial<Record<AiToolTab, string>>>(
    {}
  );
  const [errors, setErrors] = useState<Partial<Record<AiToolTab, string>>>({});
  const [copied, setCopied] = useState(false);

  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const defenseSummary = defenseDraft ?? project.description ?? "";

  const textStats = useMemo(() => {
    const trimmed = reportText.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const chars = reportText.length;
    const paragraphs = trimmed
      ? trimmed.split(/\n+/).filter((line) => line.trim().length > 0).length
      : 0;
    const readingMinutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / 200));

    return { words, chars, paragraphs, readingMinutes };
  }, [reportText]);

  const callAiEndpoint = async (
    tab: AiToolTab,
    url: string,
    payload: Record<string, unknown>,
    fallbackError: string
  ) => {
    setLoadingTab(tab);
    setCopied(false);
    setErrors((prev) => ({ ...prev, [tab]: undefined }));

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as { result?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || fallbackError);
      }

      const content = data.result?.trim() ?? "";
      if (!content) {
        throw new Error("AI chưa trả về nội dung. Vui lòng thử lại.");
      }

      setResults((prev) => ({ ...prev, [tab]: content }));
    } catch (err) {
      setErrors((prev) => ({
        ...prev,
        [tab]:
          err instanceof Error
            ? err.message
            : "Không thể kết nối tới dịch vụ AI.",
      }));
    } finally {
      setLoadingTab((current) => (current === tab ? null : current));
    }
  };

  const handleRunDefense = () => {
    const trimmed = defenseSummary.trim();
    if (!trimmed) {
      setErrors((prev) => ({
        ...prev,
        defense: "Vui lòng nhập tóm tắt nội dung dự án trước khi hỏi đáp phản biện.",
      }));
      return;
    }

    void callAiEndpoint(
      "defense",
      "/api/ai/defense",
      { projectName: project.name, summary: trimmed },
      "Không thể tạo câu hỏi phản biện bằng AI."
    );
  };

  const handleRunSlides = () => {
    void callAiEndpoint(
      "slides",
      "/api/ai/slides",
      {
        projectName: project.name,
        description: project.description,
        tasks: tasks.map(({ title, status }) => ({ title, status })),
        memberNames,
      },
      "Không thể tạo dàn ý slide bằng AI."
    );
  };

  const handleRunProofread = () => {
    const trimmed = reportText.trim();
    if (!trimmed) {
      setErrors((prev) => ({
        ...prev,
        proofread: "Vui lòng nhập hoặc dán đoạn báo cáo cần soát lỗi.",
      }));
      return;
    }

    void callAiEndpoint(
      "proofread",
      "/api/ai/proofread",
      { text: trimmed },
      "Không thể soát lỗi văn bản bằng AI."
    );
  };

  const activeResult = results[activeTab];
  const activeError = errors[activeTab];
  const isLoading = loadingTab === activeTab;

  const handleCopy = async () => {
    if (!activeResult) return;
    try {
      await navigator.clipboard.writeText(activeResult);
      setCopied(true);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrors((prev) => ({
        ...prev,
        [activeTab]: "Không thể sao chép vào clipboard trên trình duyệt này.",
      }));
    }
  };

  const handleTabChange = (tab: AiToolTab) => {
    setActiveTab(tab);
    setCopied(false);
  };

  return (
    <section className="glass-surface rounded-2xl p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-gray-900">
            🤖 AI Studio cho Sinh viên
          </h2>
          <p className="text-xs text-gray-500">
            Luyện phản biện, lập dàn ý slide thuyết trình và soát văn phong học thuật.
          </p>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Công cụ AI Studio"
        className="mb-4 flex flex-wrap gap-2 border-b border-gray-200/80 pb-3"
      >
        {TABS.map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => handleTabChange(tab.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                selected
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "border border-gray-200 bg-white/70 text-gray-700 hover:bg-gray-50"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === "defense" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label
              htmlFor="ai-defense-summary"
              className="text-xs font-semibold text-gray-700"
            >
              Tóm tắt đề tài / phạm vi đồ án (Mock Defense)
            </label>
            <span className="text-[11px] text-gray-500">
              Dự án: {project.name}
            </span>
          </div>
          <textarea
            id="ai-defense-summary"
            rows={4}
            value={defenseSummary}
            onChange={(e) => setDefenseDraft(e.target.value)}
            disabled={isLoading}
            placeholder="Nhập mô tả bài toán, công nghệ sử dụng, kết quả đạt được để giảng viên AI đặt câu hỏi phản biện..."
            className="w-full rounded-xl border border-gray-300 bg-white px-3.5 py-2.5 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60"
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleRunDefense}
              disabled={loadingTab !== null}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {isLoading
                ? "Giảng viên đang đọc bài..."
                : "Bắt đầu hỏi đáp phản biện"}
            </button>
          </div>
        </div>
      )}

      {activeTab === "slides" && (
        <div className="space-y-3">
          <div className="rounded-xl border border-gray-200 bg-slate-50/70 p-3.5 text-xs text-gray-700">
            <p className="font-semibold text-gray-900">
              Dữ liệu đầu vào tự động từ dự án:
            </p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>
                Tên dự án: <span className="font-medium">{project.name}</span>
              </li>
              <li>
                Số công việc đang theo dõi:{" "}
                <span className="font-medium">{tasks.length}</span> đầu việc
              </li>
              <li>
                Thành viên phân công:{" "}
                <span className="font-medium">
                  {memberNames.length > 0
                    ? memberNames.join(", ")
                    : "Chưa có thành viên"}
                </span>
              </li>
            </ul>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleRunSlides}
              disabled={loadingTab !== null}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {isLoading
                ? "Đang soạn dàn ý & lời thoại..."
                : "Tạo dàn ý Slide từ tiến độ dự án"}
            </button>
          </div>
        </div>
      )}

      {activeTab === "proofread" && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl border border-gray-200 bg-white/80 px-3 py-2">
              <div className="text-[11px] text-gray-500">Số từ</div>
              <div className="text-sm font-bold text-gray-900">
                {textStats.words}
              </div>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white/80 px-3 py-2">
              <div className="text-[11px] text-gray-500">Số ký tự</div>
              <div className="text-sm font-bold text-gray-900">
                {textStats.chars}
              </div>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white/80 px-3 py-2">
              <div className="text-[11px] text-gray-500">Số đoạn</div>
              <div className="text-sm font-bold text-gray-900">
                {textStats.paragraphs}
              </div>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white/80 px-3 py-2">
              <div className="text-[11px] text-gray-500">Thời gian đọc</div>
              <div className="text-sm font-bold text-gray-900">
                {textStats.readingMinutes === 0
                  ? "0 phút"
                  : `~${textStats.readingMinutes} phút`}
              </div>
            </div>
          </div>

          <textarea
            rows={5}
            value={reportText}
            onChange={(e) => setReportText(e.target.value)}
            disabled={isLoading}
            placeholder="Dán đoạn báo cáo, phần mở đầu, hoặc nội dung tiểu luận vào đây để đếm từ tức thì và nhờ AI soát lỗi..."
            className="w-full rounded-xl border border-gray-300 bg-white px-3.5 py-2.5 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60"
          />

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleRunProofread}
              disabled={loadingTab !== null}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {isLoading
                ? "Đang soát lỗi & văn phong..."
                : "AI soát lỗi & văn phong học thuật"}
            </button>
          </div>
        </div>
      )}

      {isLoading && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-indigo-200/70 bg-indigo-50/60 px-4 py-3 text-sm text-indigo-700">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
          <span>AI đang xử lý yêu cầu, vui lòng chờ giây lát...</span>
        </div>
      )}

      {activeError && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {activeError}
        </div>
      )}

      {activeResult && !isLoading && (
        <div className="mt-4 rounded-xl border border-indigo-200/80 bg-white/90 p-4">
          <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-gray-200/70 pb-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
              Kết quả từ AI Studio
            </span>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              {copied ? "✓ Đã sao chép" : "Sao chép kết quả"}
            </button>
          </div>
          <div className="whitespace-pre-wrap text-sm leading-relaxed text-gray-800">
            {activeResult}
          </div>
        </div>
      )}
    </section>
  );
};

export default AiToolsPanel;
