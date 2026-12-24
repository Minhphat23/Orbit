"use client";

import React, { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  addProjectResource,
  deleteProjectResource,
  listProjectResources,
} from "@/lib/v3";
import type { Project, ProjectResource } from "@/types/database";

export interface ProjectNotesResourcesProps {
  project: Project;
  userId: string | null;
  canManage: boolean;
  onProjectUpdated: () => void;
}

const RESOURCE_CATEGORIES = [
  "Tài liệu",
  "Thiết kế",
  "Mã nguồn",
  "Slide",
  "Khác",
] as const;

type ResourceCategory = (typeof RESOURCE_CATEGORIES)[number];

const CATEGORY_BADGE_CLASS: Record<string, string> = {
  "Tài liệu": "bg-sky-50 text-sky-700 ring-sky-600/20",
  "Thiết kế": "bg-pink-50 text-pink-700 ring-pink-600/20",
  "Mã nguồn": "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  Slide: "bg-amber-50 text-amber-700 ring-amber-600/20",
  "Khác": "bg-slate-100 text-slate-700 ring-slate-500/20",
};

function toSafeHref(url: string): string {
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export const ProjectNotesResources: React.FC<ProjectNotesResourcesProps> = ({
  project,
  userId,
  canManage,
  onProjectUpdated,
}) => {
  // Draft states default to null so prop updates reflect automatically when untouched
  const [notesDraft, setNotesDraft] = useState<string | null>(null);
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesStatus, setNotesStatus] = useState<string | null>(null);

  const [resources, setResources] = useState<ProjectResource[]>([]);
  const [loadedProjectId, setLoadedProjectId] = useState<string | null>(null);
  const [resourcesError, setResourcesError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [category, setCategory] = useState<ResourceCategory>("Tài liệu");
  const [addingResource, setAddingResource] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [pinnedDraft, setPinnedDraft] = useState<string | null>(null);
  const [savingPinned, setSavingPinned] = useState(false);
  const [pinnedStatus, setPinnedStatus] = useState<string | null>(null);

  const [webhookDraft, setWebhookDraft] = useState<string | null>(null);
  const [savingWebhook, setSavingWebhook] = useState(false);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [webhookStatus, setWebhookStatus] = useState<string | null>(null);

  const sharedNotesValue = notesDraft ?? project.shared_notes ?? "";
  const pinnedValue = pinnedDraft ?? project.pinned_announcement ?? "";
  const webhookValue = webhookDraft ?? project.webhook_url ?? "";
  const loadingResources = loadedProjectId !== project.id;

  useEffect(() => {
    let cancelled = false;

    const loadResources = async () => {
      try {
        const items = await listProjectResources(project.id);
        if (cancelled) return;
        setResources(items);
        setResourcesError(null);
      } catch (err) {
        if (cancelled) return;
        setResourcesError(
          err instanceof Error
            ? err.message
            : "Không thể tải thư viện tài liệu."
        );
      } finally {
        if (!cancelled) {
          setLoadedProjectId(project.id);
        }
      }
    };

    void loadResources();

    return () => {
      cancelled = true;
    };
  }, [project.id]);

  const handleSaveNotes = async () => {
    if (!canManage || savingNotes) return;
    setSavingNotes(true);
    setNotesStatus(null);
    try {
      const { error } = await supabase
        .from("projects")
        .update({ shared_notes: sharedNotesValue })
        .eq("id", project.id);
      if (error) throw new Error(error.message);
      setNotesDraft(null);
      setNotesStatus("Đã lưu ghi chú chung.");
      onProjectUpdated();
    } catch (err) {
      setNotesStatus(
        err instanceof Error ? err.message : "Không thể lưu ghi chú chung."
      );
    } finally {
      setSavingNotes(false);
    }
  };

  const handleAddResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) {
      setResourcesError("Bạn cần đăng nhập để thêm tài liệu.");
      return;
    }
    if (!title.trim() || !url.trim()) {
      setResourcesError("Vui lòng nhập tiêu đề và đường dẫn hợp lệ.");
      return;
    }

    setAddingResource(true);
    setResourcesError(null);
    try {
      const created = await addProjectResource({
        project_id: project.id,
        title: title.trim(),
        url: url.trim(),
        category,
        added_by: userId,
      });
      setResources((prev) => [created, ...prev]);
      setTitle("");
      setUrl("");
      setCategory("Tài liệu");
    } catch (err) {
      setResourcesError(
        err instanceof Error ? err.message : "Không thể thêm tài liệu."
      );
    } finally {
      setAddingResource(false);
    }
  };

  const handleDeleteResource = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    setResourcesError(null);
    try {
      await deleteProjectResource(id);
      setResources((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setResourcesError(
        err instanceof Error ? err.message : "Không thể xóa tài liệu."
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleSavePinned = async () => {
    if (!canManage || savingPinned) return;
    setSavingPinned(true);
    setPinnedStatus(null);
    try {
      const { error } = await supabase
        .from("projects")
        .update({ pinned_announcement: pinnedValue.trim() })
        .eq("id", project.id);
      if (error) throw new Error(error.message);
      setPinnedDraft(null);
      setPinnedStatus("Đã cập nhật thông báo ghim.");
      onProjectUpdated();
    } catch (err) {
      setPinnedStatus(
        err instanceof Error ? err.message : "Không thể lưu thông báo ghim."
      );
    } finally {
      setSavingPinned(false);
    }
  };

  const handleSaveWebhook = async () => {
    if (!canManage || savingWebhook) return;
    setSavingWebhook(true);
    setWebhookStatus(null);
    try {
      const { error } = await supabase
        .from("projects")
        .update({ webhook_url: webhookValue.trim() })
        .eq("id", project.id);
      if (error) throw new Error(error.message);
      setWebhookDraft(null);
      setWebhookStatus("Đã lưu Webhook URL.");
      onProjectUpdated();
    } catch (err) {
      setWebhookStatus(
        err instanceof Error ? err.message : "Không thể lưu Webhook URL."
      );
    } finally {
      setSavingWebhook(false);
    }
  };

  const handleTestWebhook = async () => {
    if (!canManage || testingWebhook) return;
    const targetUrl = webhookValue.trim();
    if (!targetUrl) {
      setWebhookStatus("Vui lòng nhập Webhook URL trước khi gửi thử.");
      return;
    }

    setTestingWebhook(true);
    setWebhookStatus(null);
    try {
      const res = await fetch("/api/webhook/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          webhookUrl: targetUrl,
          message: `Kabanio đã kết nối thành công với dự án ${project.name}`,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error || "Gửi thông báo test thất bại.");
      }
      setWebhookStatus("Đã gửi thông báo test thành công!");
    } catch (err) {
      setWebhookStatus(
        err instanceof Error ? err.message : "Không thể gửi thông báo test."
      );
    } finally {
      setTestingWebhook(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Ghi chú chung của nhóm */}
      <section className="glass-surface rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              📝 Ghi chú chung của nhóm
            </h2>
            <p className="text-xs text-slate-500">
              {canManage
                ? "Lưu lại quy ước nhóm, phân công tổng quan hoặc link họp cố định."
                : "Chế độ chỉ đọc — chỉ Trưởng nhóm hoặc Phó nhóm có thể chỉnh sửa."}
            </p>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={handleSaveNotes}
              disabled={savingNotes}
              className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
            >
              {savingNotes ? "Đang lưu..." : "Lưu ghi chú"}
            </button>
          )}
        </div>

        <textarea
          value={sharedNotesValue}
          onChange={(e) => {
            setNotesDraft(e.target.value);
            setNotesStatus(null);
          }}
          readOnly={!canManage}
          rows={5}
          placeholder={
            canManage
              ? "Nhập ghi chú chung cho cả nhóm (ví dụ: Lịch họp tối thứ 4, tiêu chuẩn nộp bài...)"
              : "Chưa có ghi chú chung nào từ nhóm trưởng."
          }
          className="mt-3 w-full rounded-xl border border-slate-200 bg-white/80 px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none read-only:cursor-default read-only:bg-slate-50/70"
        />

        {notesStatus && (
          <p className="mt-2 text-xs font-medium text-indigo-700">
            {notesStatus}
          </p>
        )}
      </section>

      {/* 2. Thư viện tài liệu & Link chung */}
      <section className="glass-surface rounded-2xl p-5">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            📚 Thư viện tài liệu &amp; Link chung
          </h2>
          <p className="text-xs text-slate-500">
            Tổng hợp Google Docs, Figma, GitHub, Canva Slide của dự án.
          </p>
        </div>

        <form
          onSubmit={handleAddResource}
          className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-12"
        >
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Tên tài liệu (vd: Slide báo cáo tuần 4)"
            className="sm:col-span-4 rounded-xl border border-slate-200 bg-white/80 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
          />
          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://..."
            className="sm:col-span-4 rounded-xl border border-slate-200 bg-white/80 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as ResourceCategory)}
            className="sm:col-span-2 rounded-xl border border-slate-200 bg-white/80 px-2.5 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
          >
            {RESOURCE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={addingResource || !userId}
            className="sm:col-span-2 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
          >
            {addingResource ? "Đang thêm..." : "+ Thêm link"}
          </button>
        </form>

        {resourcesError && (
          <p className="mt-2.5 text-xs font-medium text-rose-600">
            {resourcesError}
          </p>
        )}

        <div className="mt-4">
          {loadingResources ? (
            <p className="py-4 text-center text-xs text-slate-500">
              Đang tải tài liệu...
            </p>
          ) : resources.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500">
              Chưa có tài liệu nào. Hãy thêm link đầu tiên cho nhóm!
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {resources.map((item) => {
                const badgeClass =
                  CATEGORY_BADGE_CLASS[item.category] ??
                  CATEGORY_BADGE_CLASS["Khác"];
                const canDelete = canManage || item.added_by === userId;
                return (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/70 p-3 transition hover:bg-white"
                  >
                    <a
                      href={toSafeHref(item.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-w-0 flex-1 group"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${badgeClass}`}
                        >
                          {item.category}
                        </span>
                        <span className="truncate text-sm font-semibold text-slate-900 group-hover:text-indigo-600">
                          {item.title}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs text-slate-500">
                        {item.url}
                      </p>
                    </a>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteResource(item.id)}
                        disabled={deletingId === item.id}
                        aria-label={`Xóa ${item.title}`}
                        className="shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-rose-600 transition hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                      >
                        {deletingId === item.id ? "..." : "Xóa"}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 3. Thông báo ghim & Webhook Discord/Telegram */}
      {canManage && (
        <section className="glass-surface rounded-2xl p-5 space-y-5">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              📌 Thông báo ghim &amp; Webhook Discord/Telegram
            </h2>
            <p className="text-xs text-slate-500">
              Cấu hình thông báo nổi bật cho nhóm và kênh nhận nhắc việc tự động.
            </p>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Thông báo ghim (Pinned Announcement)
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={pinnedValue}
                onChange={(e) => {
                  setPinnedDraft(e.target.value);
                  setPinnedStatus(null);
                }}
                placeholder="Vd: Chốt slide trước 20h thứ Sáu tuần này!"
                className="flex-1 rounded-xl border border-slate-200 bg-white/80 px-3.5 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSavePinned}
                disabled={savingPinned}
                className="shrink-0 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
              >
                {savingPinned ? "Đang lưu..." : "Lưu ghim"}
              </button>
            </div>
            {pinnedStatus && (
              <p className="text-xs font-medium text-indigo-700">
                {pinnedStatus}
              </p>
            )}
          </div>

          <div className="space-y-2 border-t border-slate-200/70 pt-4">
            <label className="block text-xs font-semibold text-slate-700">
              Discord / Telegram Webhook URL
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="url"
                value={webhookValue}
                onChange={(e) => {
                  setWebhookDraft(e.target.value);
                  setWebhookStatus(null);
                }}
                placeholder="https://discord.com/api/webhooks/..."
                className="flex-1 rounded-xl border border-slate-200 bg-white/80 px-3.5 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleSaveWebhook}
                  disabled={savingWebhook}
                  className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
                >
                  {savingWebhook ? "Đang lưu..." : "Lưu Webhook"}
                </button>
                <button
                  type="button"
                  onClick={handleTestWebhook}
                  disabled={testingWebhook}
                  className="rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-white disabled:opacity-60 cursor-pointer"
                >
                  {testingWebhook ? "Đang gửi..." : "🔔 Gửi thông báo test"}
                </button>
              </div>
            </div>
            {webhookStatus && (
              <p className="text-xs font-medium text-indigo-700">
                {webhookStatus}
              </p>
            )}
          </div>
        </section>
      )}
    </div>
  );
};

export default ProjectNotesResources;
