"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GeneratedSong, MusicStyle } from "@/app/api/ai/music/route";
import { postAiJson } from "@/lib/aiClient";

export interface ChatMusicModalProps {
  conversationName: string;
  messages: Array<{ sender_name: string; content: string }>;
  onClose: () => void;
}

type SongNote = GeneratedSong["notes"][number];

const STYLE_OPTIONS: ReadonlyArray<{ value: MusicStyle; label: string }> = [
  { value: "lofi", label: "🎧 Lofi Chill" },
  { value: "pop", label: "✨ Pop Vui tươi" },
  { value: "piano", label: "🎹 Piano Nhẹ nhàng" },
  { value: "chiptune", label: "👾 Chiptune 8-bit" },
];

const STYLE_LABEL_MAP: Record<MusicStyle, string> = {
  lofi: "🎧 Lofi Chill",
  pop: "✨ Pop Vui tươi",
  piano: "🎹 Piano Nhẹ nhàng",
  chiptune: "👾 Chiptune 8-bit",
};

const EQUALIZER_WEIGHTS = [0.6, 0.95, 0.75, 1, 0.8, 0.9, 0.65] as const;

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function getTotalBeats(song: GeneratedSong): number {
  const noteMax = song.notes.reduce(
    (max, n) => Math.max(max, n.startBeat + n.durationBeats),
    0
  );
  const bassMax = song.bass.reduce(
    (max, b) => Math.max(max, b.startBeat + b.durationBeats),
    0
  );
  const lyricMax = song.lyrics.reduce(
    (max, l) => Math.max(max, l.startBeat + 4),
    0
  );
  return Math.max(16, noteMax, bassMax, lyricMax);
}

function createAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  return Ctx ? new Ctx() : null;
}

function scheduleSynthNote(
  ctx: AudioContext,
  destination: AudioNode,
  note: SongNote,
  style: MusicStyle,
  songStartTime: number,
  secPerBeat: number,
  isBass: boolean
): void {
  const freq = midiToHz(note.midi);
  const start = songStartTime + note.startBeat * secPerBeat;
  const durationSec = Math.max(0.08, note.durationBeats * secPerBeat);

  const attack = style === "piano" ? 0.012 : style === "chiptune" ? 0.008 : 0.025;
  const decay = Math.min(0.12, durationSec * 0.3);
  const release =
    style === "piano"
      ? Math.min(0.24, durationSec * 0.35)
      : Math.min(0.12, durationSec * 0.25);

  const peakGain = isBass
    ? style === "chiptune"
      ? 0.13
      : 0.18
    : style === "chiptune"
      ? 0.14
      : 0.2;
  const sustainGain = peakGain * (style === "piano" ? 0.45 : 0.65);

  const sustainEnd = Math.max(
    start + attack + decay,
    start + durationSec - release * 0.4
  );
  const end = sustainEnd + release;

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, start);
  env.gain.linearRampToValueAtTime(peakGain, start + attack);
  env.gain.linearRampToValueAtTime(sustainGain, start + attack + decay);
  env.gain.setValueAtTime(sustainGain, sustainEnd);
  env.gain.exponentialRampToValueAtTime(0.0001, end);
  env.connect(destination);

  if (style === "piano") {
    const fundamental = ctx.createOscillator();
    fundamental.type = "sine";
    fundamental.frequency.setValueAtTime(freq, start);
    fundamental.connect(env);
    fundamental.start(start);
    fundamental.stop(end + 0.02);

    const harmonic = ctx.createOscillator();
    const harmonicGain = ctx.createGain();
    harmonic.type = "triangle";
    harmonic.frequency.setValueAtTime(freq * 2, start);
    harmonicGain.gain.setValueAtTime(isBass ? 0.18 : 0.26, start);
    harmonic.connect(harmonicGain);
    harmonicGain.connect(env);
    harmonic.start(start);
    harmonic.stop(end + 0.02);
    return;
  }

  const osc = ctx.createOscillator();
  if (style === "lofi") {
    osc.type = isBass ? "sine" : "triangle";
  } else if (style === "pop") {
    osc.type = isBass ? "triangle" : "sawtooth";
  } else {
    osc.type = "square";
  }

  osc.frequency.setValueAtTime(freq, start);
  osc.connect(env);
  osc.start(start);
  osc.stop(end + 0.02);
}

export const ChatMusicModal: React.FC<ChatMusicModalProps> = ({
  conversationName,
  messages,
  onClose,
}) => {
  const [style, setStyle] = useState<MusicStyle>("lofi");
  const [song, setSong] = useState<GeneratedSong | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentBeat, setCurrentBeat] = useState(0);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafIdRef = useRef<number | null>(null);

  const teardownAudio = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (audioCtxRef.current) {
      const ctx = audioCtxRef.current;
      audioCtxRef.current = null;
      void ctx.close().catch(() => undefined);
    }
  }, []);

  const stopPlayback = useCallback(() => {
    teardownAudio();
    setIsPlaying(false);
    setCurrentBeat(0);
  }, [teardownAudio]);

  const handleClose = useCallback(() => {
    teardownAudio();
    onClose();
  }, [onClose, teardownAudio]);

  useEffect(() => {
    return () => {
      teardownAudio();
    };
  }, [teardownAudio]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        handleClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleClose]);

  const totalBeats = useMemo(() => (song ? getTotalBeats(song) : 0), [song]);

  const orderedLyrics = useMemo(() => {
    if (!song) return [];
    return [...song.lyrics].sort((a, b) => a.startBeat - b.startBeat);
  }, [song]);

  const activeLyricIndex = useMemo(() => {
    if (!isPlaying || orderedLyrics.length === 0) return -1;
    let active = -1;
    for (let i = 0; i < orderedLyrics.length; i++) {
      if (currentBeat >= orderedLyrics[i].startBeat) {
        active = i;
      }
    }
    return active;
  }, [isPlaying, orderedLyrics, currentBeat]);

  const handleGenerate = async () => {
    const hasContent = messages.some((m) => m.content.trim().length > 0);
    if (!hasContent) {
      setError("Cần có ít nhất 1 tin nhắn trong khung chat để sáng tác nhạc.");
      return;
    }

    stopPlayback();
    setLoading(true);
    setError(null);

    try {
      const data = await postAiJson<{ song: GeneratedSong }>("/api/ai/music", {
        conversationName,
        style,
        messages,
      });
      setSong(data.song);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể sáng tác nhạc lúc này. Vui lòng thử lại."
      );
    } finally {
      setLoading(false);
    }
  };

  const handlePlay = () => {
    if (!song) return;
    stopPlayback();

    const ctx = createAudioContext();
    if (!ctx) {
      setError("Trình duyệt không hỗ trợ Web Audio API để phát nhạc.");
      return;
    }

    audioCtxRef.current = ctx;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.75, ctx.currentTime);
    masterGain.connect(ctx.destination);

    let synthBus: AudioNode = masterGain;
    if (song.style === "lofi" || song.style === "pop") {
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(
        song.style === "lofi" ? 1100 : 1800,
        ctx.currentTime
      );
      filter.Q.setValueAtTime(song.style === "lofi" ? 0.7 : 0.9, ctx.currentTime);
      filter.connect(masterGain);
      synthBus = filter;
    }

    const secPerBeat = 60 / song.bpm;
    const startTime = ctx.currentTime + 0.06;
    const songTotalBeats = getTotalBeats(song);

    for (const note of song.notes) {
      scheduleSynthNote(ctx, synthBus, note, song.style, startTime, secPerBeat, false);
    }
    for (const bassNote of song.bass) {
      scheduleSynthNote(
        ctx,
        synthBus,
        bassNote,
        song.style,
        startTime,
        secPerBeat,
        true
      );
    }

    setIsPlaying(true);
    setCurrentBeat(0);

    const tick = () => {
      if (audioCtxRef.current !== ctx) return;
      const elapsed = Math.max(0, ctx.currentTime - startTime);
      const beat = elapsed / secPerBeat;
      if (beat >= songTotalBeats) {
        stopPlayback();
        return;
      }
      setCurrentBeat(beat);
      rafIdRef.current = window.requestAnimationFrame(tick);
    };

    rafIdRef.current = window.requestAnimationFrame(tick);
  };

  const progressPct =
    totalBeats > 0 ? Math.min(100, (currentBeat / totalBeats) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleClose();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="chat-music-title"
    >
      <div className="glass-modal max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-gray-200 bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2
              id="chat-music-title"
              className="text-lg font-semibold text-gray-900"
            >
              🎵 Phòng thu AI từ khung chat
            </h2>
            <p className="text-sm text-gray-500">
              Kênh chat:{" "}
              <span className="font-medium text-gray-700">
                {conversationName || "Nhóm bạn"}
              </span>{" "}
              ({messages.length} tin nhắn)
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">
              Chọn thể loại nhạc
            </p>
            <div className="flex flex-wrap gap-2">
              {STYLE_OPTIONS.map((option) => {
                const active = style === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setStyle(option.value)}
                    disabled={loading}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                      active
                        ? "border-indigo-500 bg-indigo-600 text-white shadow-sm"
                        : "border-gray-200 bg-gray-50 text-gray-700 hover:border-indigo-300 hover:bg-indigo-50"
                    } disabled:opacity-50`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:from-indigo-700 hover:to-purple-700 disabled:opacity-60"
          >
            {loading ? "⏳ Đang sáng tác giai điệu..." : "🎵 Sáng tác nhạc từ khung chat"}
          </button>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          {song && (
            <div className="space-y-4 rounded-xl border border-indigo-100 bg-indigo-50/50 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1.5">
                  <h3 className="text-base font-bold text-gray-900">
                    {song.title}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-full bg-purple-100 px-2.5 py-0.5 font-medium text-purple-700">
                      {song.mood}
                    </span>
                    <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 font-medium text-indigo-700">
                      {song.bpm} BPM
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700">
                      {STYLE_LABEL_MAP[song.style]}
                    </span>
                  </div>
                </div>

                <div
                  className="flex h-8 items-end gap-1 rounded-lg bg-white/70 px-2.5 py-1.5 shadow-inner"
                  aria-hidden="true"
                >
                  {EQUALIZER_WEIGHTS.map((weight, idx) => {
                    const wave = isPlaying
                      ? 0.25 +
                        0.75 *
                          Math.abs(
                            Math.sin(currentBeat * (2.6 + idx * 0.45) + idx * 1.1)
                          ) *
                          weight
                      : 0.22;
                    return (
                      <span
                        key={idx}
                        className={`w-1 rounded-full transition-colors ${
                          isPlaying
                            ? "bg-gradient-to-t from-indigo-600 to-pink-500"
                            : "bg-gray-300"
                        }`}
                        style={{ height: `${Math.round(wave * 100)}%` }}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={isPlaying ? stopPlayback : handlePlay}
                    className={`rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-sm ${
                      isPlaying
                        ? "bg-rose-600 hover:bg-rose-700"
                        : "bg-emerald-600 hover:bg-emerald-700"
                    }`}
                  >
                    {isPlaying ? "⏹️ Dừng" : "▶️ Phát nhạc"}
                  </button>
                  <span className="text-xs font-medium text-gray-500">
                    Phách {Math.min(Math.ceil(totalBeats), Math.floor(currentBeat))} /{" "}
                    {Math.ceil(totalBeats)}
                  </span>
                </div>

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-200">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-pink-500"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Lời bài hát Karaoke
                </p>
                <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                  {orderedLyrics.map((lyric, idx) => {
                    const isActive = idx === activeLyricIndex;
                    return (
                      <div
                        key={`${lyric.startBeat}-${idx}`}
                        className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition ${
                          isActive
                            ? "border border-indigo-300 bg-indigo-600 font-semibold text-white shadow-sm"
                            : "bg-white/75 text-gray-700"
                        }`}
                      >
                        <span>{lyric.line}</span>
                        <span
                          className={`shrink-0 text-[11px] ${
                            isActive ? "text-indigo-100" : "text-gray-400"
                          }`}
                        >
                          #{Math.round(lyric.startBeat)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ChatMusicModal;
