"use client";

import React, { useRef, useState } from "react";
import { callOrbitAi } from "@/lib/aiClient";

interface VoicePlayerProps {
  src: string;
  isMine?: boolean;
}

interface TranscriptState {
  src: string;
  text: string;
}

interface ErrorState {
  src: string;
  message: string;
}

const WAVEFORM_BARS = [
  35, 60, 85, 45, 95, 70, 50, 80, 100, 65, 40, 75, 90, 55, 70, 45, 60, 35,
] as const;

const SPEED_OPTIONS = [1, 1.5, 2] as const;
type PlaybackSpeed = (typeof SPEED_OPTIONS)[number];

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const rounded = Math.floor(seconds);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function VoicePlayer({ src, isMine = false }: VoicePlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speedIndex, setSpeedIndex] = useState(0);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcriptState, setTranscriptState] = useState<TranscriptState | null>(null);
  const [transcriptVisible, setTranscriptVisible] = useState(true);
  const [errorState, setErrorState] = useState<ErrorState | null>(null);

  const speed: PlaybackSpeed = SPEED_OPTIONS[speedIndex];
  const progress =
    duration > 0 && Number.isFinite(duration)
      ? Math.min(1, Math.max(0, currentTime / duration))
      : 0;
  const activeBars = Math.round(progress * WAVEFORM_BARS.length);
  const activeTranscript =
    transcriptState && transcriptState.src === src ? transcriptState.text : null;
  const activeError =
    errorState && errorState.src === src ? errorState.message : null;

  const togglePlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio) return;

    if (audio.paused) {
      audio.playbackRate = speed;
      void audio.play().catch(() => {
        setIsPlaying(false);
      });
    } else {
      audio.pause();
    }
  };

  const handleCycleSpeed = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextIndex = (speedIndex + 1) % SPEED_OPTIONS.length;
    const nextSpeed = SPEED_OPTIONS[nextIndex];
    setSpeedIndex(nextIndex);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextSpeed;
    }
  };

  const handleTranscribe = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isTranscribing) return;

    if (activeTranscript !== null) {
      setTranscriptVisible((prev) => !prev);
      return;
    }

    const requestSrc = src;
    setIsTranscribing(true);
    setErrorState(null);

    try {
      const result = await callOrbitAi<{ transcript: string }>(
        "/api/ai/transcribe",
        { audioUrl: requestSrc }
      );
      const text = result.transcript?.trim() || "Không phát hiện lời nói.";
      setTranscriptState({ src: requestSrc, text });
      setTranscriptVisible(true);
    } catch (err) {
      setErrorState({
        src: requestSrc,
        message:
          err instanceof Error
            ? err.message
            : "Không thể chuyển giọng nói thành văn bản.",
      });
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) {
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const targetTime = ratio * audio.duration;
    audio.currentTime = targetTime;
    setCurrentTime(targetTime);
  };

  const syncDuration = (audio: HTMLAudioElement) => {
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      setDuration(audio.duration);
    }
  };

  const timeLabel =
    duration > 0
      ? `${formatDuration(currentTime)} / ${formatDuration(duration)}`
      : formatDuration(currentTime);

  const hasTranscript = activeTranscript !== null;

  return (
    <div
      className="flex min-w-[216px] max-w-[272px] flex-col gap-1.5 py-0.5 select-none"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-2.5">
        <audio
          key={src}
          ref={audioRef}
          src={src}
          preload="metadata"
          onLoadedMetadata={(e) => syncDuration(e.currentTarget)}
          onDurationChange={(e) => syncDuration(e.currentTarget)}
          onTimeUpdate={(e) => {
            setCurrentTime(e.currentTarget.currentTime);
            syncDuration(e.currentTarget);
          }}
          onPlay={(e) => {
            e.currentTarget.playbackRate = speed;
            setIsPlaying(true);
          }}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            setIsPlaying(false);
            setCurrentTime(0);
          }}
        />

        <button
          type="button"
          onClick={togglePlay}
          aria-label={isPlaying ? "Tạm dừng tin nhắn thoại" : "Phát tin nhắn thoại"}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition active:scale-95 ${
            isMine
              ? "bg-white/20 text-white hover:bg-white/30"
              : "bg-cobalt text-white hover:bg-cobalt-hover"
          }`}
        >
          {isPlaying ? (
            <svg
              viewBox="0 0 20 20"
              fill="currentColor"
              aria-hidden="true"
              className="h-4 w-4"
            >
              <rect x="5" y="4" width="3.5" height="12" rx="1" />
              <rect x="11.5" y="4" width="3.5" height="12" rx="1" />
            </svg>
          ) : (
            <svg
              viewBox="0 0 20 20"
              fill="currentColor"
              aria-hidden="true"
              className="ml-0.5 h-4 w-4"
            >
              <path d="M6.2 4.3a1 1 0 0 1 1.52-.85l8.4 5.7a1 1 0 0 1 0 1.7l-8.4 5.7A1 1 0 0 1 6.2 15.7V4.3Z" />
            </svg>
          )}
        </button>

        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div
            role="slider"
            tabIndex={0}
            aria-label="Tiến độ tin nhắn thoại"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(currentTime)}
            onClick={handleSeek}
            onKeyDown={(e) => {
              const audio = audioRef.current;
              if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) {
                return;
              }
              if (e.key === "ArrowRight") {
                e.stopPropagation();
                const next = Math.min(audio.duration, audio.currentTime + 2);
                audio.currentTime = next;
                setCurrentTime(next);
              } else if (e.key === "ArrowLeft") {
                e.stopPropagation();
                const next = Math.max(0, audio.currentTime - 2);
                audio.currentTime = next;
                setCurrentTime(next);
              }
            }}
            className="flex h-6 cursor-pointer items-center gap-[3px]"
          >
            {WAVEFORM_BARS.map((height, idx) => {
              const isActive = idx < activeBars || (isPlaying && idx === 0);
              return (
                <span
                  key={idx}
                  style={{ height: `${height}%` }}
                  className={`w-[3px] flex-1 rounded-full transition-colors ${
                    isMine
                      ? isActive
                        ? "bg-white"
                        : "bg-white/35"
                      : isActive
                        ? "bg-cobalt"
                        : "bg-stone-blue/35"
                  }`}
                />
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-[11px] font-medium tabular-nums ${
                isMine ? "text-white/85" : "text-muted"
              }`}
            >
              {timeLabel}
            </span>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleCycleSpeed}
                aria-label={`Tốc độ phát ${speed}x`}
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums transition active:scale-95 ${
                  isMine
                    ? "bg-white/20 text-white hover:bg-white/30"
                    : "bg-cobalt-tint text-cobalt hover:bg-cobalt/15"
                }`}
              >
                {speed}x
              </button>

              <button
                type="button"
                onClick={handleTranscribe}
                disabled={isTranscribing}
                aria-pressed={hasTranscript && transcriptVisible}
                aria-label={
                  isTranscribing
                    ? "Đang chuyển giọng nói thành văn bản"
                    : hasTranscript
                      ? transcriptVisible
                        ? "Ẩn bản chép lời"
                        : "Hiện bản chép lời"
                      : "Chuyển giọng nói thành văn bản"
                }
                title="Chuyển giọng nói thành văn bản"
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold transition active:scale-95 disabled:opacity-65 ${
                  isMine
                    ? hasTranscript && transcriptVisible
                      ? "bg-white text-cobalt"
                      : "bg-white/20 text-white hover:bg-white/30"
                    : hasTranscript && transcriptVisible
                      ? "bg-cobalt text-white"
                      : "bg-cobalt-tint text-cobalt hover:bg-cobalt/15"
                }`}
              >
                {isTranscribing ? "..." : "A"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {activeError && (
        <p
          className={`rounded-xl border px-2.5 py-1.5 text-[11px] leading-snug ${
            isMine
              ? "border-white/25 bg-white/10 text-white"
              : "border-line bg-surface text-red-600"
          }`}
        >
          {activeError}
        </p>
      )}

      {hasTranscript && transcriptVisible && (
        <div
          className={`rounded-xl border px-2.5 py-2 text-[12px] leading-relaxed select-text ${
            isMine
              ? "border-white/20 bg-white/15 text-white"
              : "border-line bg-surface text-ink"
          }`}
        >
          <div className="mb-1 flex items-center justify-between gap-2">
            <span
              className={`text-[10px] font-semibold uppercase tracking-wide ${
                isMine ? "text-white/75" : "text-muted"
              }`}
            >
              Chuyển văn bản
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setTranscriptVisible(false);
              }}
              className={`text-[10px] font-semibold transition ${
                isMine
                  ? "text-white/80 hover:text-white"
                  : "text-cobalt hover:underline"
              }`}
            >
              Ẩn
            </button>
          </div>
          <p className="break-words whitespace-pre-wrap">{activeTranscript}</p>
        </div>
      )}
    </div>
  );
}
