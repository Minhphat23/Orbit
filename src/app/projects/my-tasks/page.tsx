"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CountdownBadge } from "@/components/CountdownBadge";
import { PriorityBadge } from "@/components/StatusBadge";
import { useTheme } from "@/components/ThemeProvider";
import { fireConfetti } from "@/lib/confetti";
import { playSuccess } from "@/lib/sounds";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { awardUserXp, getUserLevelBadge } from "@/lib/v3";
import { getMascotEvolution } from "@/lib/v4";
import type { Task, TaskStatus } from "@/types/database";

type FilterStatus = "all" | TaskStatus;

interface ProjectRef {
  id: string;
  name: string;
}

interface TaskWithProject extends Task {
  project: ProjectRef | null;
}

interface RawTaskRow extends Task {
  projects?: ProjectRef | ProjectRef[] | null;
}

const FILTER_OPTIONS: ReadonlyArray<{ value: FilterStatus; label: string }> = [
  { value: "all", label: "Tất cả" },
  { value: "todo", label: "Chưa xong" },
  { value: "doing", label: "Đang làm" },
  { value: "done", label: "Đã xong" },
];

const STATUS_OPTIONS: ReadonlyArray<{ value: TaskStatus; label: string }> = [
  { value: "todo", label: "Chưa xong" },
  { value: "doing", label: "Đang làm" },
  { value: "done", label: "Đã xong" },
];

function extractProject(raw: RawTaskRow["projects"]): ProjectRef | null {
  if (!raw) return null;
  if (Array.isArray(raw)) {
    return raw[0] ?? null;
  }
  return raw;
}

export default function MyTasksPage() {
  const { userId, profile } = useTheme();
  const [tasks, setTasks] = useState<TaskWithProject[]>([]);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterStatus>("all");
  const [search, setSearch] = useState("");
  const [updatingIds, setUpdatingIds] = useState<Record<string, boolean>>({});

  const loading = Boolean(userId && isSupabaseConfigured && loadedUserId !== userId);

  useEffect(() => {
    if (!userId || !isSupabaseConfigured) return;

    let active = true;
    supabase
      .from("tasks")
      .select(
        "id, project_id, title, description, status, priority, assignee_id, due_date, created_at, projects (id, name)"
      )
      .eq("assignee_id", userId)
      .order("due_date", { ascending: true, nullsFirst: false })
      .then(({ data, error: queryError }) => {
        if (!active) return;
        if (queryError) {
          setError(queryError.message);
          return;
        }
        const rows = ((data as RawTaskRow[] | null) ?? []).map((row) => ({
          id: row.id,
          project_id: row.project_id,
          title: row.title,
          description: row.description,
          status: row.status,
          priority: row.priority,
          assignee_id: row.assignee_id,
          due_date: row.due_date,
          created_at: row.created_at,
          project: extractProject(row.projects),
        }));
        setTasks(rows);
        setError(null);
      })
      .then(
        () => {
          if (active) setLoadedUserId(userId);
        },
        () => {
          if (active) {
            setError("Không thể tải danh sách công việc.");
            setLoadedUserId(userId);
          }
        }
      );

    return () => {
      active = false;
    };
  }, [userId]);

  const counts = useMemo(() => {
    const map: Record<FilterStatus, number> = {
      all: tasks.length,
      todo: 0,
      doing: 0,
      done: 0,
    };
    for (const task of tasks) {
      map[task.status] += 1;
    }
    return map;
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return tasks.filter((task) => {
      if (filter !== "all" && task.status !== filter) return false;
      if (!keyword) return true;
      const inTitle = task.title.toLowerCase().includes(keyword);
      const inDesc = task.description.toLowerCase().includes(keyword);
      const inProject = (task.project?.name ?? "").toLowerCase().includes(keyword);
      return inTitle || inDesc || inProject;
    });
  }, [filter, search, tasks]);

  async function handleStatusChange(task: TaskWithProject, nextStatus: TaskStatus) {
    if (task.status === nextStatus || updatingIds[task.id]) return;

    const prevStatus = task.status;
    setError(null);
    setUpdatingIds((prev) => ({ ...prev, [task.id]: true }));
    setTasks((prev) =>
      prev.map((item) =>
        item.id === task.id ? { ...item, status: nextStatus } : item
      )
    );

    const { error: updateError } = await supabase
      .from("tasks")
      .update({ status: nextStatus })
      .eq("id", task.id);

    if (updateError) {
      setTasks((prev) =>
        prev.map((item) =>
          item.id === task.id ? { ...item, status: prevStatus } : item
        )
      );
      setError(updateError.message);
      setUpdatingIds((prev) => ({ ...prev, [task.id]: false }));
      return;
    }

    if (prevStatus !== "done" && nextStatus === "done") {
      playSuccess();
      fireConfetti();
      if (userId) {
        await awardUserXp(userId, 15);
      }
    }

    setUpdatingIds((prev) => ({ ...prev, [task.id]: false }));
  }

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Việc của tôi</h1>
          <p className="mt-1 text-sm text-slate-600">
            Theo dõi tất cả công việc được giao trên mọi dự án.
          </p>
        </div>
        <Link
          href="/projects"
          className="glass-surface inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition hover:opacity-90"
        >
          ← Danh sách dự án
        </Link>
      </div>

      {!isSupabaseConfigured ? (
        <div className="glass-surface rounded-2xl p-6 text-sm text-slate-600">
          Chưa cấu hình kết nối Supabase. Vui lòng thiết lập biến môi trường để sử dụng.
        </div>
      ) : !userId ? (
        <div className="glass-surface rounded-2xl p-6 text-center">
          <p className="text-sm text-slate-600">
            Vui lòng đăng nhập để xem các công việc được giao cho bạn.
          </p>
          <Link
            href="/projects"
            className="mt-3 inline-flex rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
          >
            Đi tới trang Dự án
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {(() => {
            const doneCount = counts.done;
            const totalCount = counts.all;
            const percent =
              totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
            const xp = profile?.xp ?? 0;
            const streakDays = profile?.streak_days ?? 0;
            const level = getUserLevelBadge(xp);
            const evo = getMascotEvolution(xp);

            return (
              <section aria-label="Thành tích cá nhân" className="space-y-2">
                <h2 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  Thành tích cá nhân
                </h2>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <div className="glass-surface rounded-2xl p-3.5">
                    <p className="text-xs font-medium text-slate-500">
                      Việc đã hoàn thành
                    </p>
                    <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                      {doneCount} / {totalCount}
                    </p>
                  </div>
                  <div className="glass-surface rounded-2xl p-3.5">
                    <p className="text-xs font-medium text-slate-500">
                      Tỷ lệ hoàn thành
                    </p>
                    <p className="mt-1 text-xl font-bold tabular-nums text-indigo-600">
                      {percent}%
                    </p>
                  </div>
                  <div className="glass-surface rounded-2xl p-3.5">
                    <p className="text-xs font-medium text-slate-500">
                      Kinh nghiệm &amp; Cấp bậc
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                      {xp} XP
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-slate-600">
                      {level.emoji} {level.title} • {evo.badge} {evo.tier}
                    </p>
                  </div>
                  <div className="glass-surface rounded-2xl p-3.5">
                    <p className="text-xs font-medium text-slate-500">
                      Chuỗi ngày học
                    </p>
                    <p className="mt-1 text-xl font-bold tabular-nums text-amber-600">
                      🔥 {streakDays} ngày
                    </p>
                  </div>
                </div>
              </section>
            );
          })()}

          <div className="glass-surface rounded-2xl p-3.5 sm:p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-2">
                {FILTER_OPTIONS.map((opt) => {
                  const active = filter === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setFilter(opt.value)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? "bg-indigo-600 text-white shadow-sm"
                          : "border border-slate-200/80 bg-white/70 text-slate-700 hover:bg-white"
                      }`}
                    >
                      <span>{opt.label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                          active
                            ? "bg-white/20 text-white"
                            : "bg-slate-200/70 text-slate-600"
                        }`}
                      >
                        {counts[opt.value]}
                      </span>
                    </button>
                  );
                })}
              </div>

              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm theo tên việc hoặc dự án..."
                className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 sm:w-64"
              />
            </div>
          </div>

          {error ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50/90 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          ) : null}

          {loading ? (
            <div className="glass-surface rounded-2xl p-6 text-center text-sm text-slate-500">
              Đang tải công việc của bạn...
            </div>
          ) : filteredTasks.length === 0 ? (
            <div className="glass-surface rounded-2xl p-8 text-center">
              <p className="text-sm font-medium text-slate-600">
                {tasks.length === 0
                  ? "Bạn chưa được giao công việc nào."
                  : "Không có công việc phù hợp với bộ lọc hiện tại."}
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {filteredTasks.map((task) => {
                const isUpdating = Boolean(updatingIds[task.id]);
                const projectName = task.project?.name ?? "Dự án";
                return (
                  <li
                    key={task.id}
                    className="glass-surface rounded-2xl p-4 transition hover:shadow-md"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2
                            className={`text-sm font-semibold sm:text-base ${
                              task.status === "done"
                                ? "text-slate-400 line-through"
                                : "text-slate-900"
                            }`}
                          >
                            {task.title}
                          </h2>
                          <Link
                            href={`/projects/${task.project_id}`}
                            className="inline-flex items-center rounded-full border border-indigo-200/80 bg-indigo-50/80 px-2.5 py-0.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100"
                          >
                            {projectName}
                          </Link>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <PriorityBadge priority={task.priority} />
                          <CountdownBadge
                            deadline={task.due_date}
                            done={task.status === "done"}
                            compact
                          />
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center justify-end">
                        <select
                          aria-label={`Trạng thái của ${task.title}`}
                          value={task.status}
                          disabled={isUpdating}
                          onChange={(e) =>
                            void handleStatusChange(
                              task,
                              e.target.value as TaskStatus
                            )
                          }
                          className="w-full rounded-xl border border-slate-200/90 bg-white/85 px-3 py-1.5 text-xs font-semibold text-slate-700 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 sm:w-auto"
                        >
                          {STATUS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </main>
  );
}
