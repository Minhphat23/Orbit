import React from "react";
import { TaskPriority, TaskStatus } from "@/types/database";

export interface StatusBadgeProps {
  status: TaskStatus;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status }) => {
  const config: Record<TaskStatus, { label: string; className: string }> = {
    todo: {
      label: "Cần làm",
      className: "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20",
    },
    doing: {
      label: "Đang làm",
      className: "bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-600/20",
    },
    done: {
      label: "Đã xong",
      className: "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20",
    },
  };

  const current = config[status] || {
    label: status,
    className: "bg-gray-50 text-gray-700 ring-1 ring-inset ring-gray-600/20",
  };

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${current.className}`}
    >
      {current.label}
    </span>
  );
};

export interface PriorityBadgeProps {
  priority: TaskPriority;
}

export const PriorityBadge: React.FC<PriorityBadgeProps> = ({ priority }) => {
  const config: Record<TaskPriority, { label: string; className: string }> = {
    low: {
      label: "Thấp",
      className: "bg-slate-50 text-slate-600 ring-1 ring-inset ring-slate-500/20",
    },
    medium: {
      label: "Trung bình",
      className: "bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-600/20",
    },
    high: {
      label: "Cao",
      className: "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20",
    },
  };

  const current = config[priority] || {
    label: priority,
    className: "bg-gray-50 text-gray-700 ring-1 ring-inset ring-gray-600/20",
  };

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${current.className}`}
    >
      {current.label}
    </span>
  );
};
