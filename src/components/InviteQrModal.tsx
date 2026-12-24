"use client";

import React, { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

export interface InviteQrModalProps {
  projectName: string;
  inviteCode: string;
  onClose: () => void;
}

export const InviteQrModal: React.FC<InviteQrModalProps> = ({
  projectName,
  inviteCode,
  onClose,
}) => {
  const [origin, setOrigin] = useState("");
  const [copiedType, setCopiedType] = useState<"link" | "code" | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setOrigin(window.location.origin);
    });
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const joinPath = `/projects?join=${encodeURIComponent(inviteCode)}`;
  const inviteUrl = origin ? `${origin}${joinPath}` : joinPath;

  const copyText = async (value: string, type: "link" | "code") => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedType(type);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopiedType(null), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="invite-qr-title"
    >
      <div className="glass-surface w-full max-w-sm rounded-2xl p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="invite-qr-title"
              className="text-lg font-semibold text-gray-900"
            >
              Mời thành viên bằng QR
            </h2>
            <p className="mt-0.5 truncate text-xs text-gray-500">
              {projectName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="rounded-lg px-2 py-1 text-sm text-gray-500 transition hover:bg-black/5 hover:text-gray-800"
          >
            ✕
          </button>
        </div>

        <div className="flex flex-col items-center">
          {/* Force solid white card so QR stays scannable in Midnight Dark theme */}
          <div
            className="rounded-2xl border border-slate-200 p-4 shadow-sm"
            style={{ backgroundColor: "#ffffff" }}
          >
            <QRCodeSVG
              value={inviteUrl}
              size={200}
              level="M"
              bgColor="#ffffff"
              fgColor="#0f172a"
              title={`Mã QR mời tham gia dự án ${projectName}`}
            />
          </div>

          <p className="mt-4 text-xs text-gray-500">
            Quét mã QR hoặc dùng mã mời bên dưới để tham gia nhóm
          </p>

          <div className="mt-2 rounded-xl border border-gray-200 px-4 py-2 font-mono text-lg font-bold tracking-[0.25em] text-gray-900">
            {inviteCode}
          </div>

          <p className="mt-2 max-w-full truncate text-[11px] text-gray-500">
            {inviteUrl}
          </p>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => copyText(inviteUrl, "link")}
            className="rounded-xl bg-indigo-600 px-3 py-2 text-xs font-medium text-white transition hover:bg-indigo-700"
          >
            {copiedType === "link" ? "✓ Đã sao chép link" : "Sao chép link mời"}
          </button>
          <button
            type="button"
            onClick={() => copyText(inviteCode, "code")}
            className="rounded-xl border border-gray-300 px-3 py-2 text-xs font-medium text-gray-700 transition hover:bg-black/5"
          >
            {copiedType === "code" ? "✓ Đã sao chép mã" : "Sao chép mã"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default InviteQrModal;
