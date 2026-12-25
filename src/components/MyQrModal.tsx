"use client";

import React, { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Avatar } from "@/components/Avatar";

interface MyQrModalProps {
  open: boolean;
  userId: string;
  username: string;
  avatarUrl?: string | null;
  onClose: () => void;
}

export function MyQrModal({
  open,
  userId,
  username,
  avatarUrl,
  onClose,
}: MyQrModalProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  if (!open) return null;

  const shareUrl = `${
    typeof window !== "undefined"
      ? window.location.origin
      : "https://orbit-chat-vn.vercel.app"
  }/people?add=${userId}`;

  const handleCopyLink = async () => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else if (typeof document !== "undefined") {
        const input = document.createElement("textarea");
        input.value = shareUrl;
        input.setAttribute("readonly", "");
        input.style.position = "absolute";
        input.style.left = "-9999px";
        document.body.appendChild(input);
        input.select();
        document.execCommand("copy");
        document.body.removeChild(input);
      }
      setCopied(true);
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Mã QR kết bạn Orbit"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm overflow-hidden rounded-3xl border border-line bg-surface text-ink shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="porcelain-glass flex items-center justify-between border-b border-line px-5 py-3.5">
          <div>
            <h2 className="text-sm font-bold text-ink">Mã QR của tôi</h2>
            <p className="text-[11px] text-muted">
              Quét mã để kết bạn nhanh trên Orbit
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

        <div className="flex flex-col items-center bg-page/55 px-6 pt-6 pb-5">
          <div className="flex w-full flex-col items-center rounded-3xl border border-line bg-surface p-5 shadow-xs">
            <Avatar src={avatarUrl} name={username} size="xl" />

            <h3 className="mt-3 max-w-full truncate text-base font-bold text-ink">
              {username}
            </h3>
            <span className="mt-0.5 rounded-full bg-cobalt-tint px-2.5 py-0.5 text-[11px] font-semibold text-cobalt">
              Orbit Messenger
            </span>

            <div className="mt-4 rounded-2xl border border-line bg-white p-4 shadow-2xs">
              <QRCodeSVG
                value={shareUrl}
                size={184}
                bgColor="#FFFFFF"
                fgColor="#0A49B5"
                level="M"
                includeMargin={false}
              />
            </div>

            <p className="mt-3 text-center text-xs text-stone-blue">
              Đưa mã QR này cho bạn bè quét để gửi lời mời kết bạn
            </p>
          </div>

          <button
            type="button"
            onClick={handleCopyLink}
            className={`mt-4 flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold transition active:scale-[0.99] ${
              copied
                ? "border border-cobalt/30 bg-cobalt-tint text-cobalt"
                : "bg-cobalt text-white hover:bg-cobalt-hover"
            }`}
          >
            {copied ? (
              <>
                <svg
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  aria-hidden="true"
                  className="h-4 w-4"
                >
                  <path
                    fillRule="evenodd"
                    d="M16.704 5.29a1 1 0 0 1 .006 1.414l-7.2 7.25a1 1 0 0 1-1.42 0l-3.4-3.42a1 1 0 1 1 1.418-1.41L8.8 11.83l6.49-6.534a1 1 0 0 1 1.414-.006Z"
                    clipRule="evenodd"
                  />
                </svg>
                <span>Đã sao chép link kết bạn!</span>
              </>
            ) : (
              <>
                <svg
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  aria-hidden="true"
                  className="h-4 w-4"
                >
                  <rect x="7" y="7" width="9" height="9" rx="2" />
                  <path d="M13 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" />
                </svg>
                <span>Sao chép link kết bạn</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
