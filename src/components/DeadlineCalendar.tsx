"use client";

import React, { useMemo } from "react";
import { CountdownBadge } from "@/components/CountdownBadge";
import { PriorityBadge, StatusBadge } from "@/components/StatusBadge";
import { getDisplayName } from "@/lib/profile";
import type { ProjectMember, Task, UserProfile } from "@/types/database";

export interface DeadlineCalendarProps {
  tasks: Task[];
  members: ProjectMember[];
  profilesMap: Record<string, UserProfile>;
  onSelectTask: (task: Task) => void;
}

type UrgencyTone = "done" | "overdue" | "soon" | "normal";

function getLocalTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getDiffDays(dateKey: string, todayKey: string): number {
  const [dy, dm, dd] = dateKey.split("-").map(Number);
  const [ty, tm, td] = todayKey.split("-").map(Number);
  const dueUtc = Date.UTC(dy, dm - 1, dd);
  const todayUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((dueUtc - todayUtc) / 86_400_000);
}

function formatDateHeading(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return dateKey;
  return new Date(y, m - 1, d).toLocaleDateString("vi-VN", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function getDateRelativeLabel(diffDays: number): string {
  if (diffDays < 0) return `Quá hạn ${Math.abs(diffDays)} ngày`;
  if (diffDays === 0) return "Hôm nay";
  if (diffDays === 1) return "Ngày mai";
  return `Còn ${diffDays} ngày`;
}

function getTaskTone(task: Task, todayKey: string): UrgencyTone {
  if (task.status === "done") return "done";
  if (!task.due_date) return "normal";
  const diff = getDiffDays(task.due_date.slice(0, 10), todayKey);
  if (diff < 0) return "overdue";
  if (diff <= 3) return "soon";
  return "normal";
}

const TONE_CARD_CLASSES: Record<UrgencyTone, string> = {
  done: "border-emerald-300/80 bg-emerald-50/75 hover:bg-emerald-50",
  overdue: "border-rose-300/90 bg-rose-50/85 hover:bg-rose-50",
  soon: "border-amber-300/90 bg-amber-50/80 hover:bg-amber-50",
  normal: "border-slate-200/80 bg-white/70 hover:bg-white/95",
};

const TONE_LABEL: Record<UrgencyTone, { text: string; className: string } | null> = {
  done: { text: "Hoàn thành", className: "text-emerald-700" },
  overdue: { text: "Quá hạn", className: "text-rose-700 font-semibold" },
  soon: { text: "Sắp đến hạn", className: "text-amber-700 font-semibold" },
  normal: null,
};

export const DeadlineCalendar: React.FC<DeadlineCalendarProps> = ({
  tasks,
  members,
  profilesMap,
  onSelectTask,
}) => {
  const todayKey = getLocalTodayKey();

  const memberEmailMap = useMemo(
    () => new Map(members.map((m) => [m.user_id, m.user_email])),
    [members]
  );

  const { datedGroups, undatedTasks } = useMemo(() => {
    const groupsMap = new Map<string, Task[]>();
    const undated: Task[] = [];

    for (const task of tasks) {
      const key = task.due_date ? task.due_date.slice(0, 10) : "";
      if (!key) {
        undated.push(task);
        continue;
      }
      const list = groupsMap.get(key);
      if (list) {
        list.push(task);
      } else {
        groupsMap.set(key, [task]);
      }
    }

    const sortedDates = Array.from(groupsMap.keys()).sort((a, b) =>
      a.localeCompare(b)
    );

    return {
      datedGroups: sortedDates.map((dateKey) => ({
        dateKey,
        diffDays: getDiffDays(dateKey, todayKey),
        tasks: groupsMap.get(dateKey) ?? [],
      })),
      undatedTasks: undated,
    };
  }, [tasks, todayKey]);

  const getAssigneeDisplay = (assigneeId: string | null): string => {
    if (!assigneeId) return "Chưa phân công";
    return getDisplayName(
      profilesMap[assigneeId],
      memberEmailMap.get(assigneeId)
    );
  };

  if (tasks.length === 0) {
    return (
      <div className="glass-surface rounded-2xl p-8 text-center text-sm text-slate-500">
        Chưa có công việc nào để hiển thị trên lịch hạn.
      </div>
    );
  }

  const renderTaskCard = (task: Task) => {
    const tone = getTaskTone(task, todayKey);
    const toneTag = TONE_LABEL[tone];
    return (
      <button
        key={task.id}
        type="button"
        onClick={() => onSelectTask(task)}
        className={`w-full rounded-xl border p-3.5 text-left transition shadow-xs cursor-pointer ${TONE_CARD_CLASSES[tone]}`}
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p
              className={`truncate font-semibold ${
                tone === "done"
                  ? "text-emerald-900 line-through decoration-emerald-500/60"
                  : "text-slate-900"
              }`}
            >
              {task.title}
            </p>
            <p className="mt-0.5 text-xs text-slate-600">
              Phụ trách:{" "}
              <span className="font-medium text-slate-800">
                {getAssigneeDisplay(task.assignee_id)}
              </span>
              {toneTag && (
                <span className={`ml-2 ${toneTag.className}`}>
                  • {toneTag.text}
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <CountdownBadge
              deadline={task.due_date}
              done={task.status === "done"}
              compact
            />
            <StatusBadge status={task.status} />
            <PriorityBadge priority={task.priority} />
          </div>
        </div>
      </button>
    );
  };

  return (
    <section className="space-y-4">
      {datedGroups.map((group) => {
        const hasOverdue = group.tasks.some(
          (t) => t.status !== "done" && group.diffDays < 0
        );
        const hasSoon =
          !hasOverdue &&
          group.tasks.some(
            (t) => t.status !== "done" && group.diffDays >= 0 && group.diffDays <= 3
          );

        const badgeClass = hasOverdue
          ? "bg-rose-100 text-rose-700"
          : hasSoon
            ? "bg-amber-100 text-amber-800"
            : "bg-slate-100 text-slate-700";

        return (
          <div key={group.dateKey} className="glass-surface rounded-2xl p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold capitalize text-slate-900">
                📅 {formatDateHeading(group.dateKey)}
              </h3>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeClass}`}
              >
                {getDateRelativeLabel(group.diffDays)} • {group.tasks.length} việc
              </span>
            </div>
            <div className="space-y-2">{group.tasks.map(renderTaskCard)}</div>
          </div>
        );
      })}

      {undatedTasks.length > 0 && (
        <div className="glass-surface rounded-2xl p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">
              🕒 Chưa đặt hạn
            </h3>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
              {undatedTasks.length} việc
            </span>
          </div>
          <div className="space-y-2">{undatedTasks.map(renderTaskCard)}</div>
        </div>
      )}
    </section>
  );
};

export default DeadlineCalendar;
