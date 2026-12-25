import React from "react";

interface OrbitLogoProps {
  size?: number;
  className?: string;
}

export function OrbitLogo({ size = 32, className = "" }: OrbitLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="12" fill="var(--accent)" />
      <circle
        cx="20"
        cy="20"
        r="10.5"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeOpacity="0.92"
      />
      <ellipse
        cx="20"
        cy="20"
        rx="15"
        ry="6"
        transform="rotate(-28 20 20)"
        stroke="#FFFFFF"
        strokeWidth="1.8"
        strokeOpacity="0.7"
      />
      <circle cx="29.5" cy="14" r="2.6" fill="#FFFFFF" />
    </svg>
  );
}
