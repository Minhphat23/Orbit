"use client";

import React, { useMemo, useState } from "react";
import { CountdownBadge } from "@/components/CountdownBadge";
import { PriorityBadge } from "@/components/StatusBadge";
import { getDisplayName } from "@/lib/profile";
import {
  ProjectMember,
  Task,
  TaskStatus,
  UserProfile,
} from "@/types/database";

export interface TaskBoardProps {
  tasks: Task[];
  members: ProjectMember[];
  profilesMap?: Record<string, UserProfile>;
  onStatusChange: (taskId: string, status: TaskStatus) => Promise<void>;
  onSelectTask: (task: Task) => void;
}

const COLUMNS: { status: TaskStatus; title: string; accent: string }[] = [
  {
    status: "todo",
    title: "Cần làm",
    accent: "border-t-amber-400 bg-amber-50/40",
  },
  {
    status: "doing",
    title: "Đang làm",
    accent: "border-t-blue-500 bg-blue-50/40",
  },
  {
    status: "done",
    title: "Đã xong",
    accent: "border-t-emerald-500 bg-emerald-50/40",
  },
];

function formatDate(dateStr: string | null): string | null {
  if (!dateStr) return null;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr.slice(0, 10);
  return parsed.toLocaleDateString("vi-VN");
}

export const TaskBoard: React.FC<TaskBoardProps> = ({
  tasks,
  members,
  profilesMap = {},
  onStatusChange,
  onSelectTask,
}) => {
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<TaskStatus | null>(null);

  const memberMap = useMemo(() => {
    const map = new Map<string, ProjectMember>();
    for (const member of members) {
      map.set(member.user_id, member);
    }
    return map;
  }, [members]);

  const handleChange = async (taskId: string, nextStatus: TaskStatus) => {
    setUpdatingId(taskId);
    try {
      await onStatusChange(taskId, nextStatus);
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      {COLUMNS.map((column) => {
        const columnTasks = tasks.filter((t) => t.status === column.status);
        const isDropTarget = dragOverColumn === column.status;

        return (
          <section
            key={column.status}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              if (dragOverColumn !== column.status) {
                setDragOverColumn(column.status);
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setDragOverColumn(null);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDragOverColumn(null);
              setDraggingId(null);
              const taskId = e.dataTransfer.getData("text/plain");
              if (!taskId) return;
              const droppedTask = tasks.find((t) => t.id === taskId);
              if (droppedTask && droppedTask.status !== column.status) {
                void handleChange(taskId, column.status);
              }
            }}
            className={`flex flex-col rounded-xl border border-gray-200 border-t-4 p-3.5 transition ${column.accent} ${
              isDropTarget ? "ring-2 ring-indigo-400 bg-indigo-50/40" : ""
            }`}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-gray-800">
                {column.title}
              </h2>
              <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-gray-600 ring-1 ring-gray-200">
                {columnTasks.length}
              </span>
            </div>

            <div className="flex flex-1 flex-col gap-3">
              {columnTasks.length === 0 ? (
                <div className="rounded-lg border border-dashed border-gray-200 bg-white/60 px-3 py-6 text-center text-xs text-gray-400">
                  Chưa có công việc
                </div>
              ) : (
                columnTasks.map((task) => {
                  const member = task.assignee_id
                    ? memberMap.get(task.assignee_id)
                    : undefined;
                  const assigneeProfile = task.assignee_id
                    ? profilesMap[task.assignee_id]
                    : undefined;
                  const assigneeName = task.assignee_id
                    ? getDisplayName(assigneeProfile, member?.user_email)
                    : null;
                  const avatarUrl = assigneeProfile?.avatar_url?.trim();
                  const formattedDue = formatDate(task.due_date);
                  const isDragging = draggingId === task.id;

                  return (
                    <article
                      key={task.id}
                      draggable={updatingId !== task.id}
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", task.id);
                        e.dataTransfer.effectAllowed = "move";
                        setDraggingId(task.id);
                      }}
                      onDragEnd={() => {
                        setDraggingId(null);
                        setDragOverColumn(null);
                      }}
                      className={`cursor-grab rounded-lg border border-gray-200 bg-white p-3.5 shadow-sm transition hover:border-indigo-200 hover:shadow active:cursor-grabbing ${
                        isDragging ? "opacity-50" : ""
                      }`}
                    >
                      <div className="mb-2 flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectTask(task)}
                          className="text-left text-sm font-semibold text-gray-900 hover:text-indigo-600"
                        >
                          {task.title}
                        </button>
                        <PriorityBadge priority={task.priority} />
                      </div>

                      <div className="mb-3 space-y-1.5 text-xs text-gray-500">
                        <div className="flex items-center gap-1.5">
                          <span className="shrink-0">Phụ trách:</span>
                          {assigneeName ? (
                            <span className="flex min-w-0 items-center gap-1.5">
                              {avatarUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={avatarUrl}
                                  alt={assigneeName}
                                  className="h-5 w-5 shrink-0 rounded-full object-cover ring-1 ring-gray-200"
                                />
                              ) : (
                                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[10px] font-semibold text-indigo-700">
                                  {assigneeName.charAt(0).toUpperCase() || "?"}
                                </span>
                              )}
                              <span className="truncate font-medium text-gray-700">
                                {assigneeName}
                              </span>
                            </span>
                          ) : (
                            <span className="font-medium text-gray-700">
                              Chưa phân công
                            </span>
                          )}
                        </div>
                        {formattedDue && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span>
                              Hạn:{" "}
                              <span className="font-medium text-gray-700">
                                {formattedDue}
                              </span>
                            </span>
                            <CountdownBadge
                              deadline={task.due_date}
                              done={task.status === "done"}
                              compact
                            />
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-gray-100 pt-2.5">
                        <label
                          htmlFor={`status-${task.id}`}
                          className="text-xs text-gray-500"
                        >
                          Trạng thái
                        </label>
                        <select
                          id={`status-${task.id}`}
                          value={task.status}
                          disabled={updatingId === task.id}
                          onChange={(e) =>
                            handleChange(task.id, e.target.value as TaskStatus)
                          }
                          className="rounded-md border border-gray-200 bg-gray-50 px-2 py-1 text-xs font-medium text-gray-700 focus:border-indigo-500 focus:outline-none disabled:opacity-50"
                        >
                          {COLUMNS.map((opt) => (
                            <option key={opt.status} value={opt.status}>
                              {opt.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
};
