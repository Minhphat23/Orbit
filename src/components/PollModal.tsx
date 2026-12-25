"use client";

import React, { useState } from "react";
import { createPoll, votePoll } from "@/lib/chat";
import type { ChatPoll } from "@/types/orbit";

interface PollModalProps {
  open: boolean;
  conversationId: string;
  userId: string;
  onClose: () => void;
  onCreated: (poll: ChatPoll) => void;
}

const MIN_OPTIONS = 2;
const MAX_OPTIONS = 5;

export function PollModal({
  open,
  conversationId,
  userId,
  onClose,
  onCreated,
}: PollModalProps) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState<string[]>(["", ""]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleOptionChange = (idx: number, value: string) => {
    setOptions((prev) => prev.map((opt, i) => (i === idx ? value : opt)));
  };

  const handleAddOption = () => {
    if (options.length >= MAX_OPTIONS) return;
    setOptions((prev) => [...prev, ""]);
  };

  const handleRemoveOption = (idx: number) => {
    if (options.length <= MIN_OPTIONS) return;
    setOptions((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedQuestion = question.trim();
    const cleanOptions = options.map((o) => o.trim()).filter(Boolean);

    if (!trimmedQuestion || cleanOptions.length < MIN_OPTIONS) {
      setError("Vui lòng nhập câu hỏi và ít nhất 2 lựa chọn.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const poll = await createPoll(
        conversationId,
        userId,
        trimmedQuestion,
        cleanOptions.slice(0, MAX_OPTIONS)
      );
      setQuestion("");
      setOptions(["", ""]);
      onCreated(poll);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể tạo bình chọn."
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
            <h2 className="text-base font-bold text-ink">Tạo bình chọn</h2>
            <p className="text-xs text-muted">
              Thu thập ý kiến nhanh trong cuộc trò chuyện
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
              Câu hỏi
            </label>
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ví dụ: Tối nay ăn gì?"
              className="w-full rounded-2xl border border-line bg-page px-3.5 py-2.5 text-sm text-ink placeholder:text-muted focus:border-cobalt focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-ink">
              Các lựa chọn ({options.length}/{MAX_OPTIONS})
            </label>
            {options.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  value={opt}
                  onChange={(e) => handleOptionChange(idx, e.target.value)}
                  placeholder={`Lựa chọn ${idx + 1}`}
                  className="flex-1 rounded-2xl border border-line bg-page px-3.5 py-2 text-sm text-ink placeholder:text-muted focus:border-cobalt focus:outline-none"
                />
                {options.length > MIN_OPTIONS ? (
                  <button
                    type="button"
                    onClick={() => handleRemoveOption(idx)}
                    aria-label={`Xóa lựa chọn ${idx + 1}`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-bubble-in text-xs text-muted transition hover:text-ink"
                  >
                    ✕
                  </button>
                ) : null}
              </div>
            ))}

            {options.length < MAX_OPTIONS ? (
              <button
                type="button"
                onClick={handleAddOption}
                className="inline-flex items-center rounded-xl border border-line bg-cobalt-tint px-3 py-1.5 text-xs font-semibold text-cobalt transition hover:border-cobalt/50"
              >
                + Thêm lựa chọn
              </button>
            ) : null}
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
              {submitting ? "Đang tạo..." : "Đăng bình chọn"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface PollCardProps {
  poll: ChatPoll;
  userId: string;
  onVoted: () => void;
}

export function PollCard({ poll, userId, onVoted }: PollCardProps) {
  const [votingIdx, setVotingIdx] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const totalVotes = poll.votes.length;
  const myVote = poll.votes.find((v) => v.user_id === userId);

  const handleVote = async (idx: number) => {
    if (votingIdx !== null) return;
    setVotingIdx(idx);
    setError(null);
    try {
      await votePoll(poll.id, userId, idx);
      onVoted();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể ghi nhận bình chọn."
      );
    } finally {
      setVotingIdx(null);
    }
  };

  return (
    <div className="w-full rounded-2xl border border-line bg-surface p-3.5 text-ink">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">{poll.question}</h3>
        <span className="shrink-0 rounded-full bg-bubble-in px-2 py-0.5 text-[11px] font-medium text-muted">
          {totalVotes} lượt chọn
        </span>
      </div>

      <div className="mt-2.5 space-y-1.5">
        {poll.options.map((option, idx) => {
          const count = poll.votes.filter(
            (v) => v.option_index === idx
          ).length;
          const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
          const isMine = myVote?.option_index === idx;

          return (
            <button
              key={`${poll.id}-${idx}`}
              type="button"
              disabled={votingIdx !== null}
              onClick={() => handleVote(idx)}
              className={`relative flex w-full items-center justify-between overflow-hidden rounded-xl border px-3 py-2 text-left text-xs transition ${
                isMine
                  ? "border-cobalt bg-cobalt-tint/40 font-semibold text-ink"
                  : "border-line bg-page text-ink hover:border-stone-blue/60"
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-y-0 left-0 transition-all ${
                  isMine ? "bg-cobalt-tint" : "bg-bubble-in"
                }`}
                style={{ width: `${pct}%` }}
              />
              <span className="relative z-10 flex items-center gap-1.5 pr-2">
                {isMine ? (
                  <span className="text-cobalt">✓</span>
                ) : null}
                <span>{option}</span>
              </span>
              <span className="relative z-10 shrink-0 text-[11px] font-medium text-muted">
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {error ? (
        <p
          className="mt-2 rounded-xl px-2.5 py-1.5 text-[11px] font-medium"
          style={{
            color: "var(--danger)",
            backgroundColor: "var(--danger-bg)",
          }}
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
