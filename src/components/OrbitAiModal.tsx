"use client";

import React, { useState } from "react";
import { callOrbitAi } from "@/lib/aiClient";
import type { Message } from "@/types/orbit";

interface OrbitAiModalProps {
  open: boolean;
  initialTab?: "summary" | "ask";
  conversationTitle: string;
  messages: Message[];
  memberNames: Record<string, string>;
  onClose: () => void;
}

export function OrbitAiModal({
  open,
  initialTab = "summary",
  conversationTitle,
  messages,
  memberNames,
  onClose,
}: OrbitAiModalProps) {
  const [tab, setTab] = useState<"summary" | "ask">(initialTab);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summaryResult, setSummaryResult] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);

  if (!open) return null;

  const handleSummarize = async () => {
    setLoading(true);
    setError(null);
    try {
      const recent = messages.slice(-40).map((m) => ({
        sender: memberNames[m.sender_id] || "Thành viên",
        text:
          m.content ||
          (m.audio_url
            ? "[Tin nhắn thoại]"
            : m.image_url
              ? "[Hình ảnh]"
              : ""),
      }));
      const res = await callOrbitAi<{ summary: string }>(
        "/api/ai/chat-summary",
        {
          conversationTitle,
          messages: recent,
        }
      );
      setSummaryResult(res.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tóm tắt.");
    } finally {
      setLoading(false);
    }
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await callOrbitAi<{ reply: string }>("/api/ai/assistant", {
        prompt: question.trim(),
        context: conversationTitle,
      });
      setAnswer(res.reply);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể hỏi Orbit AI.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-line bg-surface text-ink">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-ink">Orbit AI</h2>
            <p className="text-xs text-muted">{conversationTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition hover:bg-bubble-in hover:text-ink"
          >
            ✕
          </button>
        </div>

        <div className="flex gap-2 border-b border-line px-5 py-3">
          <button
            type="button"
            onClick={() => {
              setTab("summary");
              setError(null);
            }}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === "summary"
                ? "bg-cobalt text-white"
                : "bg-bubble-in text-muted hover:text-ink"
            }`}
          >
            Tóm tắt đoạn chat
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("ask");
              setError(null);
            }}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === "ask"
                ? "bg-cobalt text-white"
                : "bg-bubble-in text-muted hover:text-ink"
            }`}
          >
            Hỏi trợ lý
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {error && (
            <div
              className="rounded-xl border px-3.5 py-2.5 text-xs font-medium"
              style={{
                borderColor: "var(--danger)",
                backgroundColor: "var(--danger-bg)",
                color: "var(--danger)",
              }}
            >
              {error}
            </div>
          )}

          {tab === "summary" ? (
            <div className="space-y-4">
              <p className="text-xs leading-relaxed text-muted">
                Tóm tắt nhanh {Math.min(messages.length, 40)} tin nhắn gần nhất
                trong cuộc trò chuyện thành các ý chính dễ đọc.
              </p>
              <button
                type="button"
                disabled={loading || messages.length === 0}
                onClick={handleSummarize}
                className="w-full rounded-full bg-cobalt py-2.5 text-xs font-semibold text-white transition hover:bg-cobalt-hover disabled:opacity-50"
              >
                {loading ? "Đang tóm tắt..." : "Tóm tắt ngay"}
              </button>
              {summaryResult && (
                <div className="whitespace-pre-wrap rounded-2xl border border-line bg-page p-4 text-xs leading-relaxed text-ink">
                  {summaryResult}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <form onSubmit={handleAsk} className="space-y-3">
                <textarea
                  rows={3}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Hỏi Orbit AI bất kỳ điều gì (gợi ý tin nhắn, dịch nhanh, lên lịch hẹn...)"
                  className="w-full resize-none rounded-2xl border border-line bg-page px-3.5 py-2.5 text-sm text-ink outline-none focus:border-cobalt"
                />
                <button
                  type="submit"
                  disabled={loading || !question.trim()}
                  className="w-full rounded-full bg-cobalt py-2.5 text-xs font-semibold text-white transition hover:bg-cobalt-hover disabled:opacity-50"
                >
                  {loading ? "Đang suy nghĩ..." : "Gửi câu hỏi"}
                </button>
              </form>
              {answer && (
                <div className="whitespace-pre-wrap rounded-2xl border border-line bg-page p-4 text-xs leading-relaxed text-ink">
                  {answer}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
