"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  addTaskSubtask,
  deleteTaskSubtask,
  listTaskSubtasks,
  toggleTaskSubtask,
} from "@/lib/v3";
import type { TaskSubtask } from "@/types/database";

interface TaskSubtasksProps {
  taskId: string;
}

export function TaskSubtasks({ taskId }: TaskSubtasksProps) {
  const [subtasks, setSubtasks] = useState<TaskSubtask[]>([]);
  const [loadedTaskId, setLoadedTaskId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [adding, setAdding] = useState(false);
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});

  const loading = loadedTaskId !== taskId;

  useEffect(() => {
    let active = true;
    listTaskSubtasks(taskId)
      .then((rows) => {
        if (!active) return;
        setSubtasks(rows);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Không thể tải danh sách việc con."
        );
      })
      .finally(() => {
        if (active) setLoadedTaskId(taskId);
      });

    return () => {
      active = false;
    };
  }, [taskId]);

  const doneCount = subtasks.filter((item) => item.done).length;
  const totalCount = subtasks.length;
  const percent =
    totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  async function handleAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = newTitle.trim();
    if (!trimmed || adding) return;

    setAdding(true);
    setError(null);
    try {
      const created = await addTaskSubtask(taskId, trimmed);
      setSubtasks((prev) => [...prev, created]);
      setNewTitle("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể thêm việc con mới."
      );
    } finally {
      setAdding(false);
    }
  }

  async function handleToggle(subtask: TaskSubtask) {
    if (busyIds[subtask.id]) return;
    const nextDone = !subtask.done;

    setError(null);
    setBusyIds((prev) => ({ ...prev, [subtask.id]: true }));
    setSubtasks((prev) =>
      prev.map((item) =>
        item.id === subtask.id ? { ...item, done: nextDone } : item
      )
    );

    try {
      await toggleTaskSubtask(subtask.id, nextDone);
    } catch (err) {
      setSubtasks((prev) =>
        prev.map((item) =>
          item.id === subtask.id ? { ...item, done: subtask.done } : item
        )
      );
      setError(
        err instanceof Error
          ? err.message
          : "Không thể cập nhật trạng thái việc con."
      );
    } finally {
      setBusyIds((prev) => ({ ...prev, [subtask.id]: false }));
    }
  }

  async function handleDelete(subtask: TaskSubtask) {
    if (busyIds[subtask.id]) return;

    setError(null);
    setBusyIds((prev) => ({ ...prev, [subtask.id]: true }));
    try {
      await deleteTaskSubtask(subtask.id);
      setSubtasks((prev) => prev.filter((item) => item.id !== subtask.id));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể xóa việc con."
      );
    } finally {
      setBusyIds((prev) => ({ ...prev, [subtask.id]: false }));
    }
  }

  return (
    <div className="space-y-2.5 rounded-xl border border-slate-200/70 bg-white/50 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700">
          Checklist việc con ({doneCount}/{totalCount})
        </span>
        {totalCount > 0 ? (
          <span className="text-[11px] font-medium tabular-nums text-slate-500">
            {percent}%
          </span>
        ) : null}
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
        <div
          className="h-full rounded-full bg-indigo-500 transition-all duration-300"
          style={{ width: `${percent}%` }}
        />
      </div>

      {error ? (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700">
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="py-1 text-xs text-slate-500">Đang tải việc con...</p>
      ) : subtasks.length === 0 ? (
        <p className="py-1 text-xs text-slate-400">
          Chưa có việc con nào. Thêm bên dưới để chia nhỏ công việc.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {subtasks.map((subtask) => {
            const isBusy = Boolean(busyIds[subtask.id]);
            return (
              <li
                key={subtask.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/60 bg-white/70 px-2.5 py-1.5"
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={subtask.done}
                    disabled={isBusy}
                    onChange={() => void handleToggle(subtask)}
                    className="h-4 w-4 shrink-0 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span
                    className={`truncate text-xs ${
                      subtask.done
                        ? "text-slate-400 line-through"
                        : "text-slate-700"
                    }`}
                    title={subtask.title}
                  >
                    {subtask.title}
                  </span>
                </label>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleDelete(subtask)}
                  aria-label={`Xóa ${subtask.title}`}
                  title="Xóa việc con"
                  className="shrink-0 rounded px-1.5 py-0.5 text-xs font-medium text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                >
                  ✕
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <form onSubmit={handleAdd} className="flex items-center gap-2 pt-0.5">
        <input
          type="text"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Thêm việc con..."
          disabled={adding}
          className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white/85 px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        />
        <button
          type="submit"
          disabled={adding || !newTitle.trim()}
          className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {adding ? "Đang thêm..." : "Thêm"}
        </button>
      </form>
    </div>
  );
}

export default TaskSubtasks;
