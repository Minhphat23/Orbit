"use client";

import React from "react";

interface AvatarProps {
  src?: string | null;
  name?: string | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  online?: boolean;
  className?: string;
}

const SIZE_MAP = {
  xs: "h-6 w-6 text-[10px]",
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-12 w-12 text-base",
  xl: "h-16 w-16 text-xl",
} as const;

export function Avatar({
  src,
  name,
  size = "md",
  online = false,
  className = "",
}: AvatarProps) {
  const initial = (name?.trim() || "O").charAt(0).toUpperCase();

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={name || "Avatar"}
          className={`${SIZE_MAP[size]} rounded-full border border-line object-cover bg-bubble-in`}
        />
      ) : (
        <div
          className={`${SIZE_MAP[size]} flex items-center justify-center rounded-full border border-line bg-cobalt-tint font-semibold text-cobalt`}
        >
          {initial}
        </div>
      )}
      {online ? (
        <span
          aria-label="Đang hoạt động"
          className="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full border-2 border-surface bg-stone-blue"
        />
      ) : null}
    </div>
  );
}
