"use client";

import React, { useEffect, useState } from "react";
import {
  deleteTaskAttachment,
  getAttachmentPublicUrl,
  listTaskAttachments,
  renameTaskAttachment,
  uploadTaskAttachment,
} from "@/lib/collaboration";
import { getDisplayName } from "@/lib/profile";
import type { TaskAttachment, UserProfile } from "@/types/database";

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10MB

export interface TaskAttachmentsProps {
  projectId: string;
  taskId: string;
  currentUserId: string | null;
  canManage: boolean;
  profilesMap: Record<string, UserProfile>;
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) {
    return `${Math.max(0, Math.round(bytes))} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(1)} KB`;
  }
  return `${(kb / 1024).toFixed(2)} MB`;
}

export const TaskAttachments: React.FC<TaskAttachmentsProps> = ({
  projectId,
  taskId,
  currentUserId,
  canManage,
  profilesMap,
}) => {
  const [attachments, setAttachments] = useState<TaskAttachment[]>([]);
  const [loadedTaskId, setLoadedTaskId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const loading = loadedTaskId !== taskId;

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const items = await listTaskAttachments(taskId);
        if (cancelled) return;
        setAttachments(items);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : "Không thể tải danh sách tệp đính kèm."
        );
      } finally {
        if (!cancelled) {
          setLoadedTaskId(taskId);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [taskId]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!currentUserId) {
      setError("Bạn cần đăng nhập để tải tệp đính kèm.");
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setError("Tệp đính kèm vượt quá giới hạn tối đa 10MB.");
      return;
    }

    setUploading(true);
    setError(null);

    try {
      const created = await uploadTaskAttachment(
        projectId,
        taskId,
        currentUserId,
        file
      );
      setAttachments((prev) => [created, ...prev]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể tải tệp lên."
      );
    } finally {
      setUploading(false);
    }
  };

  const startRename = (att: TaskAttachment) => {
    setEditingId(att.id);
    setEditingName(att.file_name);
    setError(null);
  };

  const cancelRename = () => {
    setEditingId(null);
    setEditingName("");
  };

  const handleRenameSubmit = async (attachmentId: string) => {
    const trimmed = editingName.trim();
    if (!trimmed) {
      setError("Tên tệp không được để trống.");
      return;
    }

    setBusyId(attachmentId);
    setError(null);

    try {
      const updated = await renameTaskAttachment(attachmentId, trimmed);
      setAttachments((prev) =>
        prev.map((item) => (item.id === attachmentId ? updated : item))
      );
      setEditingId(null);
      setEditingName("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể đổi tên tệp."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (att: TaskAttachment) => {
    setBusyId(att.id);
    setError(null);

    try {
      await deleteTaskAttachment(att);
      setAttachments((prev) => prev.filter((item) => item.id !== att.id));
      if (editingId === att.id) {
        cancelRename();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xóa tệp.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-gray-900">
          Tệp đính kèm & nộp bài ({attachments.length})
        </h3>

        <label
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100 ${
            uploading || !currentUserId ? "pointer-events-none opacity-50" : ""
          }`}
        >
          <span>{uploading ? "Đang tải lên..." : "+ Tải tệp lên (≤10MB)"}</span>
          <input
            type="file"
            className="hidden"
            disabled={uploading || !currentUserId}
            onChange={handleFileChange}
          />
        </label>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-xs text-gray-500">Đang tải danh sách tệp...</p>
      ) : attachments.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gray-200 px-3 py-3 text-center text-xs text-gray-500">
          Chưa có tệp đính kèm nào cho công việc này.
        </p>
      ) : (
        <ul className="max-h-60 space-y-2 overflow-y-auto pr-1">
          {attachments.map((att) => {
            const publicUrl = getAttachmentPublicUrl(att.file_path);
            const isImage = att.mime_type.startsWith("image/");
            const canEdit = canManage || att.uploader_id === currentUserId;
            const isEditing = editingId === att.id;
            const isBusy = busyId === att.id;
            const uploaderName = getDisplayName(profilesMap[att.uploader_id]);

            return (
              <li
                key={att.id}
                className="flex flex-col gap-2 rounded-xl border border-gray-100 bg-gray-50 p-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  {isImage ? (
                    <a
                      href={publicUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 overflow-hidden rounded-lg border border-gray-200 bg-white"
                      title="Xem ảnh gốc"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={publicUrl}
                        alt={att.file_name}
                        className="h-11 w-11 object-cover transition hover:scale-105"
                      />
                    </a>
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-xs font-semibold text-gray-500">
                      FILE
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          disabled={isBusy}
                          className="min-w-0 flex-1 rounded-md border border-gray-300 bg-white px-2 py-1 text-xs text-gray-900 focus:border-indigo-500 focus:outline-none"
                          aria-label="Tên tệp mới"
                        />
                        <button
                          type="button"
                          onClick={() => handleRenameSubmit(att.id)}
                          disabled={isBusy}
                          className="rounded-md bg-indigo-600 px-2 py-1 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                        >
                          Lưu
                        </button>
                        <button
                          type="button"
                          onClick={cancelRename}
                          disabled={isBusy}
                          className="rounded-md border border-gray-300 bg-white px-2 py-1 text-xs text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                        >
                          Hủy
                        </button>
                      </div>
                    ) : (
                      <a
                        href={publicUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block truncate text-sm font-medium text-indigo-600 hover:underline"
                        title={att.file_name}
                      >
                        {att.file_name}
                      </a>
                    )}

                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-gray-500">
                      <span>{formatFileSize(att.file_size)}</span>
                      <span>•</span>
                      <span className="truncate">Đăng bởi {uploaderName}</span>
                    </div>
                  </div>
                </div>

                {canEdit && !isEditing && (
                  <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => startRename(att)}
                      disabled={isBusy}
                      className="rounded-md border border-gray-200 bg-white px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                    >
                      Đổi tên
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(att)}
                      disabled={isBusy}
                      className="rounded-md border border-rose-200 bg-white px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                    >
                      {isBusy ? "Đang xóa..." : "Xóa"}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default TaskAttachments;
