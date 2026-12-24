"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTheme } from "@/components/ThemeProvider";
import {
  DEFAULT_PREFS,
  MASCOT_PRESETS,
  MASCOT_TONES,
  getDisplayName,
} from "@/lib/profile";
import { supabase } from "@/lib/supabase";
import type { MascotTone, Task } from "@/types/database";

type WidgetTab = "ai" | "chat" | "pomodoro";
type PomodoroMode = "focus" | "break";
type ChatMessage = { role: "user" | "model"; text: string };
type PendingTask = Pick<Task, "title" | "status" | "priority" | "due_date">;

const FOCUS_SECONDS = 25 * 60;
const BREAK_SECONDS = 5 * 60;

const POMODORO_CHEERS: Record<MascotTone, { focus: string; break: string }> = {
  friendly: {
    focus: "Tập trung từng chút một nhé, bạn đang làm rất tốt!",
    break: "Thư giãn vai cổ và uống một ngụm nước nào.",
  },
  strict: {
    focus: "Tắt thông báo, giữ nhịp tập trung hết phiên này!",
    break: "Nghỉ đúng 5 phút rồi quay lại xử lý việc tiếp.",
  },
  funny: {
    focus: "Cấm lướt mạng nha, xong phiên này rồi chill sau!",
    break: "Nạp lại mana 5 phút để chiến tiếp deadline nào!",
  },
};

function formatTime(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function MascotWidget() {
  const { userId, prefs, profile, userEmail } = useTheme();
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<WidgetTab>("ai");

  const [loadingAi, setLoadingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiMessage, setAiMessage] = useState<string | null>(null);

  const [tasksCache, setTasksCache] = useState<{
    userId: string;
    tasks: PendingTask[];
  } | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const [mode, setMode] = useState<PomodoroMode>("focus");
  const [secondsLeft, setSecondsLeft] = useState(FOCUS_SECONDS);
  const [running, setRunning] = useState(false);

  const isTimeUp = secondsLeft === 0;

  useEffect(() => {
    if (activeTab === "chat" && open) {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [chatMessages, chatLoading, activeTab, open]);

  useEffect(() => {
    if (!running || isTimeUp) return;

    const intervalId = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [running, isTimeUp]);

  if (!userId) {
    return null;
  }

  const activePrefs = prefs ?? {
    user_id: userId,
    ...DEFAULT_PREFS,
    updated_at: "",
  };

  const preset =
    MASCOT_PRESETS.find((item) => item.id === activePrefs.ai_mascot) ??
    MASCOT_PRESETS[0];
  const tone =
    MASCOT_TONES.find((item) => item.id === activePrefs.ai_mascot_tone) ??
    MASCOT_TONES[0];
  const displayName = getDisplayName(profile, userEmail);
  const mascotName = activePrefs.ai_mascot_name.trim() || preset.label;
  const customImage = activePrefs.ai_mascot_image.trim();
  const modeDuration = mode === "focus" ? FOCUS_SECONDS : BREAK_SECONDS;

  async function fetchPendingTasks(forceRefresh = false): Promise<PendingTask[]> {
    if (!userId) return [];
    if (!forceRefresh && tasksCache?.userId === userId) {
      return tasksCache.tasks;
    }

    const { data, error } = await supabase
      .from("tasks")
      .select("title, status, priority, due_date")
      .eq("assignee_id", userId)
      .neq("status", "done");

    if (error) {
      throw new Error(error.message);
    }

    const tasks = (data ?? []) as PendingTask[];
    setTasksCache({ userId, tasks });
    return tasks;
  }

  async function handleFetchReminder() {
    if (!userId) return;
    setLoadingAi(true);
    setAiError(null);

    try {
      const tasks = await fetchPendingTasks(true);

      const res = await fetch("/api/ai/personal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName,
          mascotName,
          mascotTone: tone.id,
          tasks,
        }),
      });

      const payload = (await res.json()) as {
        message?: string;
        error?: string;
      };

      if (!res.ok) {
        throw new Error(
          payload.error || "Không thể lấy nhắc việc từ linh vật AI."
        );
      }

      setAiMessage(
        payload.message?.trim() || "Hôm nay bạn chưa có nhắc việc mới nào."
      );
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : "Đã xảy ra lỗi khi gọi linh vật AI."
      );
    } finally {
      setLoadingAi(false);
    }
  }

  async function handleSendChat(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = chatInput.trim();
    if (!text || chatLoading || !userId) return;

    const updatedMessages: ChatMessage[] = [
      ...chatMessages,
      { role: "user", text },
    ];
    setChatMessages(updatedMessages);
    setChatInput("");
    setChatError(null);
    setChatLoading(true);

    try {
      const tasks = await fetchPendingTasks();
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName,
          mascotName,
          mascotTone: tone.id,
          tasks,
          messages: updatedMessages,
        }),
      });

      const payload = (await res.json()) as {
        reply?: string;
        error?: string;
      };

      if (!res.ok) {
        throw new Error(
          payload.error || "Không thể trò chuyện với linh vật AI."
        );
      }

      const replyText = payload.reply?.trim();
      if (!replyText) {
        throw new Error("Linh vật chưa có phản hồi, bạn thử nhắn lại nhé.");
      }

      setChatMessages((prev) => [...prev, { role: "model", text: replyText }]);
    } catch (err) {
      setChatError(
        err instanceof Error
          ? err.message
          : "Đã xảy ra lỗi khi trò chuyện với linh vật AI."
      );
    } finally {
      setChatLoading(false);
    }
  }

  function handleClearChat() {
    if (chatLoading) return;
    setChatMessages([]);
    setChatError(null);
  }

  function handleSwitchMode(nextMode: PomodoroMode) {
    setRunning(false);
    setMode(nextMode);
    setSecondsLeft(nextMode === "focus" ? FOCUS_SECONDS : BREAK_SECONDS);
  }

  function handleToggleTimer() {
    if (secondsLeft === 0) {
      setSecondsLeft(modeDuration);
      setRunning(true);
      return;
    }
    setRunning((prev) => !prev);
  }

  function handleResetTimer() {
    setRunning(false);
    setSecondsLeft(modeDuration);
  }

  return (
    <div className="fixed bottom-20 right-3 z-40 sm:bottom-5 sm:right-5 no-print flex flex-col items-end gap-3">
      {open && (
        <div
          role="dialog"
          aria-label="Trợ lý linh vật AI cá nhân"
          className="glass-surface w-[calc(100vw-1.5rem)] max-w-sm sm:w-96 rounded-2xl p-4 shadow-xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/60 bg-indigo-500/10 text-2xl shadow-sm">
                {customImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={customImage}
                    alt={mascotName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span>{preset?.emoji ?? "🐱"}</span>
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {mascotName}
                </p>
                <span className="mt-0.5 inline-flex items-center rounded-full bg-indigo-500/15 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                  Chỉ mình bạn thấy
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Đóng hộp linh vật"
              className="rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-900/5 hover:text-slate-800"
            >
              ✕
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Chức năng linh vật"
            className="mt-3 grid grid-cols-3 gap-1 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-strong)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "ai"}
              onClick={() => setActiveTab("ai")}
              className={`rounded-lg px-1.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition sm:px-2 sm:text-xs ${
                activeTab === "ai"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              ✨ Nhắc việc
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "chat"}
              onClick={() => setActiveTab("chat")}
              className={`rounded-lg px-1.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition sm:px-2 sm:text-xs ${
                activeTab === "chat"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              💬 Trò chuyện
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "pomodoro"}
              onClick={() => setActiveTab("pomodoro")}
              className={`rounded-lg px-1.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition sm:px-2 sm:text-xs ${
                activeTab === "pomodoro"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              🍅 Pomodoro
            </button>
          </div>

          {activeTab === "ai" ? (
            <div className="mt-3 space-y-2.5">
              <div className="rounded-xl border border-[var(--surface-border)] bg-[var(--surface-strong)] p-3 text-sm text-slate-700">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium text-slate-900">
                    Chào {displayName}! 👋
                  </p>
                  <span className="truncate text-[11px] font-medium text-slate-500">
                    {tone.label}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {tone.sample}
                </p>
              </div>

              {aiError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-300/80 bg-rose-50/90 px-3 py-2 text-xs font-medium text-rose-700"
                >
                  {aiError}
                </div>
              )}

              {aiMessage && (
                <div className="max-h-48 overflow-y-auto rounded-xl border border-[var(--surface-border)] bg-[var(--surface-strong)] p-3 text-xs leading-relaxed text-slate-800 whitespace-pre-wrap">
                  {aiMessage}
                </div>
              )}

              <button
                type="button"
                onClick={handleFetchReminder}
                disabled={loadingAi}
                className="w-full rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loadingAi
                  ? "Đang hỏi linh vật..."
                  : aiMessage
                    ? "↻ Làm mới nhắc việc"
                    : "Lấy nhắc việc hôm nay"}
              </button>
            </div>
          ) : activeTab === "chat" ? (
            <div className="mt-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[11px] font-medium text-slate-500">
                  Hỏi {mascotName} về đồ án, lịch học...
                </span>
                {chatMessages.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearChat}
                    disabled={chatLoading}
                    className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium text-slate-500 transition hover:bg-slate-900/5 hover:text-slate-800 disabled:opacity-50"
                  >
                    Xóa chat
                  </button>
                )}
              </div>

              <div className="max-h-60 overflow-y-auto space-y-2 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-strong)] p-2.5">
                {chatMessages.length === 0 ? (
                  <p className="py-6 text-center text-xs leading-relaxed text-slate-500">
                    Chào {displayName}! Nhắn cho {mascotName} để lên kế hoạch
                    hoặc giải đáp bài tập nhé.
                  </p>
                ) : (
                  chatMessages.map((msg, index) => (
                    <div
                      key={`${msg.role}-${index}`}
                      className={`flex ${
                        msg.role === "user" ? "justify-end" : "justify-start"
                      }`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                          msg.role === "user"
                            ? "rounded-br-sm bg-indigo-600 text-white shadow-sm"
                            : "rounded-bl-sm border border-white/70 bg-white/80 text-slate-800 shadow-sm"
                        }`}
                      >
                        {msg.text}
                      </div>
                    </div>
                  ))
                )}
                {chatLoading && (
                  <div className="flex justify-start">
                    <div className="rounded-2xl rounded-bl-sm border border-white/70 bg-white/80 px-3 py-2 text-xs text-slate-500 shadow-sm">
                      {mascotName} đang trả lời...
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {chatError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-300/80 bg-rose-50/90 px-3 py-2 text-xs font-medium text-rose-700"
                >
                  {chatError}
                </div>
              )}

              <form onSubmit={handleSendChat} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={`Nhắn cho ${mascotName}...`}
                  aria-label="Nội dung trò chuyện với linh vật"
                  disabled={chatLoading}
                  className="min-w-0 flex-1 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-strong)] px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={chatLoading || !chatInput.trim()}
                  className="shrink-0 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Gửi
                </button>
              </form>
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSwitchMode("focus")}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                    mode === "focus"
                      ? "border-indigo-500 bg-indigo-500/15 text-indigo-700"
                      : "border-[var(--surface-border)] bg-[var(--surface-strong)] text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Tập trung 25p
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchMode("break")}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                    mode === "break"
                      ? "border-emerald-500 bg-emerald-500/15 text-emerald-700"
                      : "border-[var(--surface-border)] bg-[var(--surface-strong)] text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Nghỉ 5p
                </button>
              </div>

              <div className="rounded-xl border border-[var(--surface-border)] bg-[var(--surface-strong)] px-3 py-4 text-center">
                <p className="font-mono text-3xl font-bold tracking-tight text-slate-900">
                  {formatTime(secondsLeft)}
                </p>
                {running ? (
                  <p className="mt-1.5 text-xs leading-relaxed text-indigo-600">
                    {POMODORO_CHEERS[tone.id][mode]}
                  </p>
                ) : isTimeUp ? (
                  <p className="mt-1.5 text-xs font-medium text-emerald-600">
                    Hết giờ! Bấm Đặt lại hoặc đổi chế độ nhé.
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs text-slate-500">
                    {mode === "focus"
                      ? "Sẵn sàng cho 25 phút tập trung."
                      : "Sẵn sàng cho 5 phút nghỉ ngơi."}
                  </p>
                )}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleToggleTimer}
                  className="flex-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
                >
                  {running ? "Tạm dừng" : "Bắt đầu"}
                </button>
                <button
                  type="button"
                  onClick={handleResetTimer}
                  className="rounded-xl border border-[var(--surface-border)] bg-[var(--surface-strong)] px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-900/5"
                >
                  Đặt lại
                </button>
              </div>
            </div>
          )}

          <div className="mt-3 flex justify-end border-t border-[var(--surface-border)] pt-3">
            <Link
              href="/projects/settings"
              onClick={() => setOpen(false)}
              className="inline-flex items-center justify-center rounded-xl bg-slate-900/5 px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-900/10"
            >
              Tùy chỉnh linh vật
            </Link>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={`Mở linh vật ${mascotName}`}
        className="glass-surface group relative flex h-14 w-14 items-center justify-center rounded-full shadow-lg transition hover:scale-105 active:scale-95"
      >
        {running && (
          <span
            aria-label={`Còn lại ${formatTime(secondsLeft)}`}
            className="absolute -top-2 right-0 rounded-full bg-indigo-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white shadow-sm"
          >
            {formatTime(secondsLeft)}
          </span>
        )}
        <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full">
          {customImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={customImage}
              alt={mascotName}
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="text-2xl transition-transform group-hover:scale-110">
              {preset?.emoji ?? "🐱"}
            </span>
          )}
        </span>
      </button>
    </div>
  );
}

export default MascotWidget;
