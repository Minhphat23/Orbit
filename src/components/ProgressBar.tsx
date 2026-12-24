import React from "react";

export interface ProgressBarProps {
  percent: number;
  label?: string;
  showPercent?: boolean;
}

export const ProgressBar: React.FC<ProgressBarProps> = ({
  percent,
  label,
  showPercent = true,
}) => {
  const clamped = Math.max(0, Math.min(100, percent));

  return (
    <div className="w-full">
      {(label || showPercent) && (
        <div className="mb-1.5 flex justify-between items-center text-xs font-medium text-gray-600">
          {label && <span>{label}</span>}
          {showPercent && <span className="ml-auto">{Math.round(clamped)}%</span>}
        </div>
      )}
      <div
        className="h-2.5 w-full overflow-hidden rounded-full bg-gray-100 shadow-inner"
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label || "Progress"}
      >
        <div
          className="h-full rounded-full bg-indigo-600 transition-all duration-500 ease-out"
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
};
