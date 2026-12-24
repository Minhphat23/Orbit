"use client";

import React, { useState } from "react";
import { CountdownBadge } from "@/components/CountdownBadge";
import { getDisplayName } from "@/lib/profile";
import { playSuccess } from "@/lib/sounds";
import { supabase } from "@/lib/supabase";
import {
  ProjectMember,
  Task,
  TaskPriority,
  TaskStatus,
  UserProfile,
} from "@/types/database";

export interface TaskModalProps {
  projectId: string;
  members: ProjectMember[];
  profilesMap?: Record<string, UserProfile>;
  currentUserId?: string | null;
  canManage?: boolean;
  task?: Task | null;
  allTasks?: Task[];
  onClose: () => void;
  onSaved: () => void;
  attachmentsSlot?: React.ReactNode;
  commentsSlot?: React.ReactNode;
  subtasksSlot?: React.ReactNode;
  reviewSlot?: React.ReactNode;
  memberWorkload?: Record<string, number>;
}

const STATUS_OPTIONS: { value: TaskStatus; label: string }[] = [
  { value: "todo", label: "Cần làm" },
  { value: "doing", label: "Đang làm" },
  { value: "done", label: "Đã xong" },
];

const PRIORITY_OPTIONS: { value: TaskPriority; label: string }[] = [
  { value: "low", label: "Thấp" },
  { value: "medium", label: "Trung bình" },
  { value: "high", label: "Cao" },
];

export const TaskModal: React.FC<TaskModalProps> = ({
  projectId,
  members,
  profilesMap = {},
  currentUserId = null,
  canManage = true,
  task,
  allTasks = [],
  onClose,
  onSaved,
  attachmentsSlot,
  commentsSlot,
  subtasksSlot,
  reviewSlot,
  memberWorkload,
}) => {
  const isEditing = Boolean(task);
  const readOnlyFields = isEditing && !canManage;
  const canEditStatus =
    !isEditing ||
    canManage ||
    (Boolean(currentUserId) && task?.assignee_id === currentUserId);

  const [title, setTitle] = useState(task?.title ?? "");
  const [description, setDescription] = useState(task?.description ?? "");
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? "todo");
  const [priority, setPriority] = useState<TaskPriority>(
    task?.priority ?? "medium"
  );
  const [assigneeId, setAssigneeId] = useState(task?.assignee_id ?? "");
  const [dueDate, setDueDate] = useState(
    task?.due_date ? task.due_date.slice(0, 10) : ""
  );
  const [isSos, setIsSos] = useState(Boolean(task?.is_sos));
  const [blockedBy, setBlockedBy] = useState(task?.blocked_by ?? "");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const busy = saving || deleting;
  const selectedWorkload = assigneeId
    ? (memberWorkload?.[assigneeId] ?? 0)
    : 0;

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (task && !canManage) {
      setSaving(true);
      setError(null);

      const { error: dbError } = await supabase
        .from("tasks")
        .update({ status, is_sos: isSos })
        .eq("id", task.id);

      setSaving(false);

      if (dbError) {
        setError(dbError.message || "Không thể lưu công việc.");
        return;
      }

      onSaved();
      return;
    }

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError("Vui lòng nhập tiêu đề công việc.");
      return;
    }

    setSaving(true);
    setError(null);

    const payload = {
      project_id: projectId,
      title: trimmedTitle,
      description: description.trim(),
      status,
      priority,
      assignee_id: assigneeId || null,
      due_date: dueDate || null,
      is_sos: isSos,
      blocked_by: blockedBy || null,
    };

    const { error: dbError } = task
      ? await supabase.from("tasks").update(payload).eq("id", task.id)
      : await supabase.from("tasks").insert(payload);

    setSaving(false);

    if (dbError) {
      setError(dbError.message || "Không thể lưu công việc.");
      return;
    }

    playSuccess();
    onSaved();
  };

  const handleDelete = async () => {
    if (!task || !canManage) return;
    if (!window.confirm("Bạn có chắc chắn muốn xóa công việc này?")) return;

    setDeleting(true);
    setError(null);

    const { error: dbError } = await supabase
      .from("tasks")
      .delete()
      .eq("id", task.id);

    setDeleting(false);

    if (dbError) {
      setError(dbError.message || "Không thể xóa công việc.");
      return;
    }

    playSuccess();
    onSaved();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 backdrop-blur-md sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
    >
      <div className="glass-modal max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/80 bg-white/95 p-5 shadow-2xl sm:p-6">
        <div className="mb-5 flex items-start justify-between gap-3 border-b border-gray-200/80 pb-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="task-modal-title"
              className="text-lg font-bold text-gray-900"
            >
              {isEditing ? "Chi tiết công việc" : "Thêm công việc mới"}
            </h2>
            {isEditing && task?.due_date && (
              <CountdownBadge
                deadline={task.due_date}
                done={status === "done"}
                compact
              />
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 disabled:opacity-50"
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>

        {readOnlyFields && (
          <div className="mb-4 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-800">
            {canEditStatus
              ? "Thành viên chỉ có quyền cập nhật trạng thái hoàn thành, cờ SOS, nộp file và bình luận."
              : "Bạn đang xem việc của đồng đội (chỉ người được giao hoặc Trưởng/Phó nhóm mới đổi trạng thái)."}
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="task-title"
              className="mb-1 block text-sm font-medium text-gray-700"
            >
              Tiêu đề <span className="text-rose-500">*</span>
            </label>
            <input
              id="task-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Thiết kế slide thuyết trình"
              disabled={busy || readOnlyFields}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-500"
            />
          </div>

          <div>
            <label
              htmlFor="task-description"
              className="mb-1 block text-sm font-medium text-gray-700"
            >
              Mô tả
            </label>
            <textarea
              id="task-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Chi tiết yêu cầu hoặc ghi chú..."
              disabled={busy || readOnlyFields}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-500"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="task-status"
                className="mb-1 block text-sm font-medium text-gray-700"
              >
                Trạng thái
              </label>
              <select
                id="task-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                disabled={busy}
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="task-priority"
                className="mb-1 block text-sm font-medium text-gray-700"
              >
                Độ ưu tiên
              </label>
              <select
                id="task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                disabled={busy || readOnlyFields}
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-500"
              >
                {PRIORITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="task-assignee"
                className="mb-1 block text-sm font-medium text-gray-700"
              >
                Người phụ trách
              </label>
              <select
                id="task-assignee"
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                disabled={busy || readOnlyFields}
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-500"
              >
                <option value="">Chưa phân công</option>
                {members.map((m) => {
                  const displayName = getDisplayName(
                    profilesMap[m.user_id],
                    m.user_email
                  );
                  const workloadText = memberWorkload
                    ? ` (đang giữ ${memberWorkload[m.user_id] ?? 0} việc)`
                    : "";
                  return (
                    <option key={m.user_id} value={m.user_id}>
                      {displayName}
                      {workloadText}
                    </option>
                  );
                })}
              </select>
              {selectedWorkload >= 4 && (
                <p className="mt-1.5 inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
                  ⚠️ Thành viên này đang giữ {selectedWorkload} việc chưa xong — cân nhắc chia bớt cho bạn khác!
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="task-due-date"
                className="mb-1 block text-sm font-medium text-gray-700"
              >
                Hạn hoàn thành
              </label>
              <input
                id="task-due-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                disabled={busy || readOnlyFields}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-500"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="task-blocked-by"
              className="mb-1 block text-sm font-medium text-gray-700"
            >
              ⛓️ Phụ thuộc (chờ việc khác xong trước)
            </label>
            <select
              id="task-blocked-by"
              value={blockedBy}
              onChange={(e) => setBlockedBy(e.target.value)}
              disabled={busy || !canManage}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-500"
            >
              <option value="">Không phụ thuộc</option>
              {allTasks
                .filter((t) => t.id !== task?.id)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
            </select>
          </div>

          <label
            htmlFor="task-is-sos"
            className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm font-medium transition ${
              isSos
                ? "border-rose-300 bg-rose-50 text-rose-800"
                : "border-gray-200 bg-gray-50/70 text-gray-700 hover:bg-gray-100/70"
            }`}
          >
            <input
              id="task-is-sos"
              type="checkbox"
              checked={isSos}
              onChange={(e) => setIsSos(e.target.checked)}
              disabled={busy || !canEditStatus}
              className="h-4 w-4 rounded border-gray-300 text-rose-600 focus:ring-rose-500"
            />
            <span>🆘 Bật cờ cầu cứu (đang kẹt, cần nhóm hỗ trợ)</span>
          </label>

          <div className="flex items-center justify-between gap-3 border-t border-gray-100 pt-4">
            {isEditing && canManage ? (
              <button
                type="button"
                onClick={handleDelete}
                disabled={busy}
                className="rounded-lg border border-rose-200 px-3.5 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
              >
                {deleting ? "Đang xóa..." : "Xóa công việc"}
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                {canEditStatus ? "Hủy" : "Đóng"}
              </button>
              {canEditStatus && (
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {saving
                    ? "Đang lưu..."
                    : isEditing
                      ? "Lưu thay đổi"
                      : "Tạo công việc"}
                </button>
              )}
            </div>
          </div>
        </form>

        {isEditing && subtasksSlot && (
          <div className="mt-6 border-t border-gray-200 pt-5">{subtasksSlot}</div>
        )}

        {isEditing && reviewSlot && (
          <div className="mt-6 border-t border-gray-200 pt-5">{reviewSlot}</div>
        )}

        {isEditing && attachmentsSlot && (
          <div className="mt-6 border-t border-gray-200 pt-5">
            {attachmentsSlot}
          </div>
        )}

        {isEditing && commentsSlot && (
          <div className="mt-6 border-t border-gray-200 pt-5">{commentsSlot}</div>
        )}
      </div>
    </div>
  );
};
