"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTheme } from "@/components/ThemeProvider";
import { postAiJson } from "@/lib/aiClient";
import {
  DEFAULT_PREFS,
  MASCOT_PRESETS,
  MASCOT_TONES,
  getDisplayName,
} from "@/lib/profile";
import { playBell, playClick } from "@/lib/sounds";
import { supabase } from "@/lib/supabase";
import { awardUserXp } from "@/lib/v3";
import {
  DAILY_MOODS,
  getMascotEvolution,
  saveDailyMood,
  setLiveFocusStatus,
} from "@/lib/v4";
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

function getChatStorageKey(userId: string): string {
  return `kabanio-chat-${userId}`;
}

function readStoredChat(userId: string): ChatMessage[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(getChatStorageKey(userId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ChatMessage =>
        typeof item === "object" &&
        item !== null &&
        ((item as { role?: unknown }).role === "user" ||
          (item as { role?: unknown }).role === "model") &&
        typeof (item as { text?: unknown }).text === "string"
    );
  } catch {
    return [];
  }
}

function writeStoredChat(userId: string, messages: ChatMessage[]): void {
  if (typeof window === "undefined") return;
  try {
    if (messages.length === 0) {
      window.localStorage.removeItem(getChatStorageKey(userId));
    } else {
      window.localStorage.setItem(
        getChatStorageKey(userId),
        JSON.stringify(messages)
      );
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function MascotWidget() {
  const { userId } = useTheme();
  if (!userId) {
    return null;
  }
  return <MascotWidgetInner key={userId} userId={userId} />;
}

function MascotWidgetInner({ userId }: { userId: string }) {
  const { prefs, profile, userEmail, refreshProfile } = useTheme();
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<WidgetTab>("ai");
  const [savingMood, setSavingMood] = useState(false);

  const [loadingAi, setLoadingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiMessage, setAiMessage] = useState<string | null>(null);

  const [tasksCache, setTasksCache] = useState<{
    userId: string;
    tasks: PendingTask[];
  } | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(() =>
    readStoredChat(userId)
  );
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const [mode, setMode] = useState<PomodoroMode>("focus");
  const [secondsLeft, setSecondsLeft] = useState(FOCUS_SECONDS);
  const [running, setRunning] = useState(false);
  const [rainOn, setRainOn] = useState(false);
  const focusAwardedRef = useRef(false);
  const rainAudioRef = useRef<{
    ctx: AudioContext;
    source: AudioBufferSourceNode;
    gain: GainNode;
  } | null>(null);

  const isTimeUp = secondsLeft === 0;

  function stopRainAudio() {
    const current = rainAudioRef.current;
    if (!current) return;
    rainAudioRef.current = null;
    try {
      current.source.stop();
      current.source.disconnect();
      current.gain.disconnect();
      void current.ctx.close();
    } catch {
      // Ignore already stopped/closed audio nodes
    }
  }

  useEffect(() => {
    return () => {
      stopRainAudio();
    };
  }, []);

  useEffect(() => {
    writeStoredChat(userId, chatMessages);
  }, [userId, chatMessages]);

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
          playBell();
          if ("Notification" in window && Notification.permission === "granted") {
            new Notification("Kabanio Pomodoro", {
              body: "Hết giờ tập trung! Nghỉ ngơi chút nhé 🎉",
            });
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [running, isTimeUp]);

  useEffect(() => {
    if (running && secondsLeft > 0) {
      focusAwardedRef.current = false;
      return;
    }
    if (
      isTimeUp &&
      !running &&
      mode === "focus" &&
      !focusAwardedRef.current
    ) {
      focusAwardedRef.current = true;
      void setLiveFocusStatus(userId, 0);
      void awardUserXp(userId, 20).then(() => refreshProfile());
    }
  }, [isTimeUp, running, mode, userId, secondsLeft, refreshProfile]);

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
  const evolution = getMascotEvolution(profile?.xp ?? 0);
  const todayStr = new Date().toISOString().slice(0, 10);
  const currentMood =
    profile?.daily_mood_date === todayStr ? (profile?.daily_mood ?? "") : "";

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
    setLoadingAi(true);
    setAiError(null);

    try {
      const tasks = await fetchPendingTasks(true);

      const payload = await postAiJson<{ message?: string }>(
        "/api/ai/personal",
        {
          displayName,
          mascotName,
          mascotTone: tone.id,
          tasks,
        }
      );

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
    if (!text || chatLoading) return;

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
      const payload = await postAiJson<{ reply?: string }>("/api/ai/chat", {
        displayName,
        mascotName,
        mascotTone: tone.id,
        tasks,
        messages: updatedMessages,
      });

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
    writeStoredChat(userId, []);
  }

  function handleSwitchMode(nextMode: PomodoroMode) {
    setRunning(false);
    setMode(nextMode);
    setSecondsLeft(nextMode === "focus" ? FOCUS_SECONDS : BREAK_SECONDS);
    if (mode === "focus") {
      void setLiveFocusStatus(userId, 0);
    }
  }

  function handleToggleTimer() {
    const isStarting = secondsLeft === 0 || !running;
    if (
      isStarting &&
      "Notification" in window &&
      Notification.permission === "default"
    ) {
      void Notification.requestPermission();
    }

    if (secondsLeft === 0) {
      setSecondsLeft(modeDuration);
      setRunning(true);
      if (mode === "focus") {
        void setLiveFocusStatus(userId, Math.ceil(modeDuration / 60));
      }
      return;
    }
    const nextRunning = !running;
    setRunning(nextRunning);
    if (mode === "focus") {
      void setLiveFocusStatus(
        userId,
        nextRunning ? Math.ceil(secondsLeft / 60) : 0
      );
    }
  }

  function handleSelectTab(tab: WidgetTab) {
    playClick();
    setActiveTab(tab);
  }

  function handleToggleOpen() {
    playClick();
    setOpen((prev) => !prev);
  }

  function handleResetTimer() {
    setRunning(false);
    setSecondsLeft(modeDuration);
    if (mode === "focus") {
      void setLiveFocusStatus(userId, 0);
    }
  }

  async function handleSelectMood(moodId: string) {
    if (!userId || savingMood) return;
    setSavingMood(true);
    try {
      await saveDailyMood(userId, moodId);
      await refreshProfile();
    } catch {
      // Non-blocking if v4_all.sql hasn't been executed yet
    } finally {
      setSavingMood(false);
    }
  }

  function handleToggleRain() {
    if (rainOn) {
      stopRainAudio();
      setRainOn(false);
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      const bufferSize = ctx.sampleRate * 3;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);

      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        const pink = (b0 + b1 + b2 + white * 0.1848) * 0.06;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = pink * 0.65 + lastOut * 1.4;
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = "lowpass";
      lowpass.frequency.value = 950;

      const highpass = ctx.createBiquadFilter();
      highpass.type = "highpass";
      highpass.frequency.value = 180;

      const gain = ctx.createGain();
      gain.gain.value = 0.18;

      source.connect(highpass);
      highpass.connect(lowpass);
      lowpass.connect(gain);
      gain.connect(ctx.destination);
      source.start();

      rainAudioRef.current = { ctx, source, gain };
      setRainOn(true);
    } catch {
      stopRainAudio();
      setRainOn(false);
    }
  }

  return (
    <div className="fixed bottom-20 right-3 z-40 sm:bottom-5 sm:right-5 no-print flex flex-col items-end gap-3">
      {open && (
        <div
          role="dialog"
          aria-label="Trợ lý linh vật AI cá nhân"
          className="glass-modal w-[calc(100vw-1.5rem)] max-w-sm sm:w-96 rounded-2xl border border-white/80 p-4 shadow-2xl"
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
              onClick={handleToggleOpen}
              aria-label="Đóng hộp linh vật"
              className="rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-900/5 hover:text-slate-800"
            >
              ✕
            </button>
          </div>

          <div
            aria-label="Tâm trạng hôm nay"
            className="mt-2.5 flex items-center gap-1 overflow-x-auto"
          >
            {DAILY_MOODS.map((mood) => {
              const selected = currentMood === mood.id;
              return (
                <button
                  key={mood.id}
                  type="button"
                  disabled={savingMood}
                  onClick={() => void handleSelectMood(mood.id)}
                  title={mood.label}
                  className={`shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium transition disabled:opacity-60 ${
                    selected
                      ? "border-indigo-500 bg-indigo-500/15 text-indigo-700"
                      : "border-[var(--surface-border)] bg-[var(--surface-strong)] text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {mood.emoji} {mood.label}
                </button>
              );
            })}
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
              onClick={() => handleSelectTab("ai")}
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
              onClick={() => handleSelectTab("chat")}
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
              onClick={() => handleSelectTab("pomodoro")}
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

              <button
                type="button"
                onClick={handleToggleRain}
                aria-pressed={rainOn}
                className={`w-full rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                  rainOn
                    ? "border-indigo-400 bg-indigo-500/15 text-indigo-700"
                    : "border-[var(--surface-border)] bg-[var(--surface-strong)] text-slate-600 hover:text-slate-900"
                }`}
              >
                {rainOn ? "🎧 Nhạc mưa Lofi: Bật" : "🎧 Nhạc mưa Lofi: Tắt"}
              </button>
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
        onClick={handleToggleOpen}
        aria-expanded={open}
        aria-label={`Mở linh vật ${mascotName}`}
        title={`Linh vật cấp ${evolution.tier}`}
        className={`glass-surface group relative flex h-14 w-14 items-center justify-center rounded-full shadow-lg transition hover:scale-105 active:scale-95 ${evolution.ringClass}`}
      >
        {running && (
          <span
            aria-label={`Còn lại ${formatTime(secondsLeft)}`}
            className="absolute -top-2 right-0 rounded-full bg-indigo-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white shadow-sm"
          >
            {formatTime(secondsLeft)}
          </span>
        )}
        <span
          aria-hidden="true"
          className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-white text-[11px] shadow-sm ring-1 ring-slate-200"
        >
          {evolution.badge}
        </span>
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
