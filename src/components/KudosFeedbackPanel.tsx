"use client";

import React, { useEffect, useMemo, useState } from "react";
import { getDisplayName } from "@/lib/profile";
import {
  KUDOS_BADGES,
  listAnonymousFeedback,
  listKudos,
  sendKudos,
  submitAnonymousFeedback,
} from "@/lib/v4";
import type {
  AnonymousFeedback,
  ProjectKudos,
  ProjectMember,
  UserProfile,
} from "@/types/database";

export interface KudosFeedbackPanelProps {
  projectId: string;
  userId: string | null;
  members: ProjectMember[];
  profilesMap: Record<string, UserProfile>;
}

const FEEDBACK_CATEGORIES = [
  "Tiến độ",
  "Phân công",
  "Giao tiếp",
  "Ý tưởng",
] as const;

type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
  });
}

export const KudosFeedbackPanel: React.FC<KudosFeedbackPanelProps> = ({
  projectId,
  userId,
  members,
  profilesMap,
}) => {
  const [kudosList, setKudosList] = useState<ProjectKudos[]>([]);
  const [feedbackList, setFeedbackList] = useState<AnonymousFeedback[]>([]);
  const [loadedProjectId, setLoadedProjectId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedReceiverId, setSelectedReceiverId] = useState<string>("");
  const [selectedBadge, setSelectedBadge] = useState<string>(KUDOS_BADGES[0]);
  const [kudosMessage, setKudosMessage] = useState<string>("");
  const [sendingKudos, setSendingKudos] = useState<boolean>(false);
  const [kudosError, setKudosError] = useState<string | null>(null);
  const [kudosSuccess, setKudosSuccess] = useState<string | null>(null);

  const [category, setCategory] = useState<FeedbackCategory>("Tiến độ");
  const [feedbackContent, setFeedbackContent] = useState<string>("");
  const [sendingFeedback, setSendingFeedback] = useState<boolean>(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  const loading = loadedProjectId !== projectId;

  const teammates = useMemo(
    () => members.filter((m) => m.user_id !== userId),
    [members, userId]
  );

  const effectiveReceiverId = teammates.some(
    (m) => m.user_id === selectedReceiverId
  )
    ? selectedReceiverId
    : (teammates[0]?.user_id ?? "");

  const memberEmailMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of members) {
      map.set(m.user_id, m.user_email);
    }
    return map;
  }, [members]);

  const resolveName = (uid: string): string =>
    getDisplayName(profilesMap[uid], memberEmailMap.get(uid));

  useEffect(() => {
    let cancelled = false;

    const loadAll = async () => {
      try {
        const [kudos, feedback] = await Promise.all([
          listKudos(projectId),
          listAnonymousFeedback(projectId),
        ]);
        if (cancelled) return;
        setKudosList(kudos);
        setFeedbackList(feedback);
        setLoadError(null);
      } catch (err) {
        if (cancelled) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : "Không thể tải bảng khen ngợi và góp ý ẩn danh."
        );
      } finally {
        if (!cancelled) {
          setLoadedProjectId(projectId);
        }
      }
    };

    void loadAll();

    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const handleSendKudos = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!userId || !effectiveReceiverId || sendingKudos) return;

    setSendingKudos(true);
    setKudosError(null);
    setKudosSuccess(null);

    try {
      const created = await sendKudos({
        project_id: projectId,
        sender_id: userId,
        receiver_id: effectiveReceiverId,
        badge: selectedBadge,
        message: kudosMessage,
      });
      setKudosList((prev) => [created, ...prev].slice(0, 30));
      setKudosMessage("");
      setKudosSuccess(
        `Đã gửi lời khen cho ${resolveName(effectiveReceiverId)} (+10 XP)!`
      );
    } catch (err) {
      setKudosError(
        err instanceof Error ? err.message : "Không thể gửi lời khen."
      );
    } finally {
      setSendingKudos(false);
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!userId || sendingFeedback) return;

    const trimmed = feedbackContent.trim();
    if (!trimmed) {
      setFeedbackError("Vui lòng nhập nội dung góp ý trước khi gửi.");
      return;
    }

    setSendingFeedback(true);
    setFeedbackError(null);
    setFeedbackSuccess(null);

    try {
      await submitAnonymousFeedback({
        project_id: projectId,
        author_id: userId,
        category,
        content: trimmed,
      });
      const refreshed = await listAnonymousFeedback(projectId);
      setFeedbackList(refreshed);
      setFeedbackContent("");
      setFeedbackSuccess("Đã gửi góp ý ẩn danh thành công!");
    } catch (err) {
      setFeedbackError(
        err instanceof Error ? err.message : "Không thể gửi góp ý ẩn danh."
      );
    } finally {
      setSendingFeedback(false);
    }
  };

  return (
    <div className="space-y-4">
      {loadError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50/90 px-4 py-2.5 text-sm text-rose-700">
          {loadError}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Section A: Kudos */}
        <section className="glass-surface rounded-2xl p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-gray-900">
                💛 Khen ngợi đồng đội (Kudos +10 XP)
              </h3>
              <p className="mt-0.5 text-xs text-gray-500">
                Gửi huy hiệu động viên để cộng ngay +10 XP cho thành viên.
              </p>
            </div>
          </div>

          <form onSubmit={handleSendKudos} className="space-y-3">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-700">
                  Đồng đội
                </label>
                <select
                  value={effectiveReceiverId}
                  onChange={(e) => setSelectedReceiverId(e.target.value)}
                  disabled={!userId || teammates.length === 0 || sendingKudos}
                  className="w-full rounded-xl border border-gray-200 bg-white/80 px-3 py-2 text-sm text-gray-900 outline-none focus:border-indigo-500 disabled:opacity-60"
                >
                  {teammates.length === 0 ? (
                    <option value="">Chưa có đồng đội khác</option>
                  ) : (
                    teammates.map((m) => (
                      <option key={m.user_id} value={m.user_id}>
                        {resolveName(m.user_id)}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-gray-700">
                  Huy hiệu
                </label>
                <select
                  value={selectedBadge}
                  onChange={(e) => setSelectedBadge(e.target.value)}
                  disabled={!userId || teammates.length === 0 || sendingKudos}
                  className="w-full rounded-xl border border-gray-200 bg-white/80 px-3 py-2 text-sm text-gray-900 outline-none focus:border-indigo-500 disabled:opacity-60"
                >
                  {KUDOS_BADGES.map((badge) => (
                    <option key={badge} value={badge}>
                      {badge}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-gray-700">
                Lời nhắn ngắn
              </label>
              <input
                type="text"
                maxLength={160}
                value={kudosMessage}
                onChange={(e) => setKudosMessage(e.target.value)}
                disabled={!userId || teammates.length === 0 || sendingKudos}
                placeholder="Cảm ơn bạn đã hỗ trợ phần này cực kỳ nhanh..."
                className="w-full rounded-xl border border-gray-200 bg-white/80 px-3 py-2 text-sm text-gray-900 outline-none focus:border-indigo-500 disabled:opacity-60"
              />
            </div>

            {kudosError && (
              <p className="text-xs font-medium text-rose-600">{kudosError}</p>
            )}
            {kudosSuccess && (
              <p className="text-xs font-medium text-emerald-600">
                {kudosSuccess}
              </p>
            )}

            <button
              type="submit"
              disabled={!userId || !effectiveReceiverId || sendingKudos}
              className="inline-flex w-full items-center justify-center rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sendingKudos ? "Đang gửi..." : "Gửi lời khen (+10 XP)"}
            </button>
          </form>

          <div className="mt-5 border-t border-gray-200/70 pt-4">
            <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-gray-500">
              Lời khen gần đây
            </h4>
            {loading ? (
              <p className="text-xs text-gray-500">Đang tải lời khen...</p>
            ) : kudosList.length === 0 ? (
              <p className="rounded-xl bg-slate-50/70 px-3 py-3 text-xs text-gray-500">
                Chưa có lời khen nào. Hãy là người đầu tiên gửi kudos cho đồng đội!
              </p>
            ) : (
              <ul className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                {kudosList.map((item) => (
                  <li
                    key={item.id}
                    className="rounded-xl border border-amber-200/60 bg-amber-50/50 px-3.5 py-2.5 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                        {item.badge}
                      </span>
                      <span className="text-[11px] font-medium text-gray-500">
                        +10 XP • {formatShortTime(item.created_at)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs font-semibold text-gray-800">
                      {resolveName(item.sender_id)}{" "}
                      <span className="font-normal text-gray-500">→</span>{" "}
                      {resolveName(item.receiver_id)}
                    </p>
                    {item.message && (
                      <p className="mt-1 text-xs text-gray-700">
                        {item.message}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Section B: Anonymous Midterm Feedback */}
        <section className="glass-surface rounded-2xl p-5">
          <div className="mb-4">
            <h3 className="text-base font-bold text-gray-900">
              📮 Hộp góp ý ẩn danh giữa kỳ
            </h3>
            <p className="mt-0.5 text-xs text-gray-500">
              Chia sẻ thẳng thắn để nhóm cải thiện — danh tính người gửi được
              ẩn hoàn toàn.
            </p>
          </div>

          <form onSubmit={handleSubmitFeedback} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-700">
                Chủ đề góp ý
              </label>
              <select
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as FeedbackCategory)
                }
                disabled={!userId || sendingFeedback}
                className="w-full rounded-xl border border-gray-200 bg-white/80 px-3 py-2 text-sm text-gray-900 outline-none focus:border-indigo-500 disabled:opacity-60"
              >
                {FEEDBACK_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-gray-700">
                Nội dung góp ý
              </label>
              <textarea
                rows={3}
                maxLength={600}
                value={feedbackContent}
                onChange={(e) => setFeedbackContent(e.target.value)}
                disabled={!userId || sendingFeedback}
                placeholder="Điều gì nhóm đang làm tốt hoặc cần điều chỉnh ở giai đoạn tiếp theo?"
                className="w-full resize-none rounded-xl border border-gray-200 bg-white/80 px-3 py-2 text-sm text-gray-900 outline-none focus:border-indigo-500 disabled:opacity-60"
              />
            </div>

            {feedbackError && (
              <p className="text-xs font-medium text-rose-600">
                {feedbackError}
              </p>
            )}
            {feedbackSuccess && (
              <p className="text-xs font-medium text-emerald-600">
                {feedbackSuccess}
              </p>
            )}

            <button
              type="submit"
              disabled={!userId || sendingFeedback}
              className="inline-flex w-full items-center justify-center rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sendingFeedback ? "Đang gửi..." : "Gửi góp ý ẩn danh"}
            </button>
          </form>

          <div className="mt-5 border-t border-gray-200/70 pt-4">
            <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-gray-500">
              Góp ý của nhóm
            </h4>
            {loading ? (
              <p className="text-xs text-gray-500">Đang tải góp ý...</p>
            ) : feedbackList.length === 0 ? (
              <p className="rounded-xl bg-slate-50/70 px-3 py-3 text-xs text-gray-500">
                Chưa có góp ý ẩn danh nào cho dự án này.
              </p>
            ) : (
              <ul className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                {feedbackList.map((fb) => (
                  <li
                    key={fb.id}
                    className="rounded-xl border border-indigo-200/60 bg-slate-50/75 px-3.5 py-2.5 text-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                        {fb.category}
                      </span>
                      <span className="text-[11px] text-gray-500">
                        Ẩn danh • {formatShortTime(fb.created_at)}
                      </span>
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-gray-700">
                      {fb.content}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

export default KudosFeedbackPanel;
