"use client";

import React, { useState } from "react";

export interface ListenTrack {
  videoId: string;
  title: string;
  startedBy: string;
}

const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

const CHILL_PRESETS: ReadonlyArray<{
  videoId: string;
  title: string;
  subtitle: string;
}> = [
  {
    videoId: "jfKfPfyJRdk",
    title: "Lofi Chill học bài",
    subtitle: "Beats nhẹ nhàng để tập trung",
  },
  {
    videoId: "4oStw0r33so",
    title: "Piano nhẹ thư giãn",
    subtitle: "Giai điệu piano êm dịu",
  },
  {
    videoId: "mPZkdNFkNps",
    title: "Tiếng mưa rơi tập trung",
    subtitle: "Âm thanh tự nhiên giúp sâu giấc & học tốt",
  },
];

export function extractYoutubeId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (YOUTUBE_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  const normalized = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  try {
    const url = new URL(normalized);
    const host = url.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, "");

    if (host === "youtu.be") {
      const candidate = url.pathname.split("/").filter(Boolean)[0] ?? "";
      return YOUTUBE_ID_REGEX.test(candidate) ? candidate : null;
    }

    if (host === "youtube.com" || host === "youtube-nocookie.com") {
      const vParam = url.searchParams.get("v");
      if (vParam && YOUTUBE_ID_REGEX.test(vParam)) {
        return vParam;
      }

      const segments = url.pathname.split("/").filter(Boolean);
      if (
        segments.length >= 2 &&
        (segments[0] === "shorts" ||
          segments[0] === "embed" ||
          segments[0] === "live")
      ) {
        const candidate = segments[1] ?? "";
        return YOUTUBE_ID_REGEX.test(candidate) ? candidate : null;
      }
    }
  } catch {
    return null;
  }

  return null;
}

interface ListenTogetherModalProps {
  open: boolean;
  onClose: () => void;
  onStart: (track: { videoId: string; title: string }) => void;
}

export function ListenTogetherModal({
  open,
  onClose,
  onStart,
}: ListenTogetherModalProps) {
  const [urlInput, setUrlInput] = useState("");
  const [titleInput, setTitleInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const resetAndClose = () => {
    setUrlInput("");
    setTitleInput("");
    setError(null);
    onClose();
  };

  const handlePresetPick = (preset: { videoId: string; title: string }) => {
    onStart({ videoId: preset.videoId, title: preset.title });
    resetAndClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const videoId = extractYoutubeId(urlInput);
    if (!videoId) {
      setError(
        "Link hoặc ID YouTube không hợp lệ. Hãy thử dán link youtube.com hoặc youtu.be."
      );
      return;
    }

    const title = titleInput.trim() || `YouTube (${videoId})`;
    onStart({ videoId, title });
    resetAndClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="listen-together-title"
        className="w-full max-w-md overflow-hidden rounded-3xl border border-line bg-surface p-5 text-ink shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-line pb-3">
          <div>
            <h2
              id="listen-together-title"
              className="text-base font-bold text-ink"
            >
              Nghe nhạc cùng nhau
            </h2>
            <p className="text-xs text-muted">
              Dán link YouTube hoặc chọn nhanh 1 playlist thư giãn
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition hover:bg-bubble-in hover:text-ink"
          >
            ✕
          </button>
        </div>

        <div className="mt-4">
          <p className="mb-2 text-xs font-semibold text-ink">
            Gợi ý chill 1 chạm
          </p>
          <div className="grid gap-2">
            {CHILL_PRESETS.map((preset) => (
              <button
                key={preset.videoId}
                type="button"
                onClick={() => handlePresetPick(preset)}
                className="flex items-center justify-between rounded-2xl border border-line bg-page px-3.5 py-2.5 text-left transition hover:border-cobalt/40 hover:bg-cobalt-tint"
              >
                <div className="min-w-0 pr-3">
                  <p className="truncate text-sm font-semibold text-ink">
                    🎵 {preset.title}
                  </p>
                  <p className="truncate text-xs text-muted">
                    {preset.subtitle}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-cobalt-tint px-2.5 py-1 text-xs font-semibold text-cobalt">
                  Phát ngay
                </span>
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3 border-t border-line pt-4">
          <div>
            <label
              htmlFor="listen-youtube-url"
              className="mb-1 block text-xs font-semibold text-ink"
            >
              Link hoặc ID YouTube
            </label>
            <input
              id="listen-youtube-url"
              type="text"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                if (error) setError(null);
              }}
              placeholder="https://www.youtube.com/watch?v=... hoặc youtu.be/..."
              className="w-full rounded-2xl border border-line bg-page px-3.5 py-2.5 text-sm text-ink placeholder:text-muted focus:border-cobalt focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="listen-track-title"
              className="mb-1 block text-xs font-semibold text-ink"
            >
              Tên bài hát / chủ đề (không bắt buộc)
            </label>
            <input
              id="listen-track-title"
              type="text"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              placeholder="Ví dụ: Học bài buổi tối"
              className="w-full rounded-2xl border border-line bg-page px-3.5 py-2.5 text-sm text-ink placeholder:text-muted focus:border-cobalt focus:outline-none"
            />
          </div>

          {error && (
            <p className="rounded-2xl bg-bubble-in px-3 py-2 text-xs text-red-600">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={resetAndClose}
              className="rounded-2xl border border-line bg-page px-4 py-2 text-xs font-semibold text-muted transition hover:bg-bubble-in hover:text-ink"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="rounded-2xl bg-cobalt px-4 py-2 text-xs font-semibold text-white transition hover:bg-cobalt-hover"
            >
              Bắt đầu nghe
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ListenTogetherBarProps {
  track: ListenTrack | null;
  onStop: () => void;
}

export function ListenTogetherBar({ track, onStop }: ListenTogetherBarProps) {
  const [expanded, setExpanded] = useState(false);

  if (!track) return null;

  return (
    <div className="border-b border-line bg-surface px-3.5 py-2 text-ink">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium text-ink">
            <span className="font-semibold text-cobalt">
              🎵 Đang nghe cùng nhau:
            </span>{" "}
            {track.title}{" "}
            <span className="text-muted">(bởi {track.startedBy})</span>
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="rounded-full bg-cobalt-tint px-3 py-1 text-xs font-semibold text-cobalt transition hover:bg-cobalt hover:text-white"
          >
            {expanded ? "Thu gọn" : "Mở nhạc"}
          </button>
          <button
            type="button"
            onClick={onStop}
            aria-label="Dừng nghe cùng nhau"
            className="flex h-7 w-7 items-center justify-center rounded-full text-xs text-muted transition hover:bg-bubble-in hover:text-ink"
          >
            ✕
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-2 overflow-hidden rounded-2xl border border-line bg-page">
          <iframe
            key={track.videoId}
            src={`https://www.youtube.com/embed/${track.videoId}?autoplay=1`}
            title={track.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            className="h-44 w-full border-0"
          />
        </div>
      )}
    </div>
  );
}
