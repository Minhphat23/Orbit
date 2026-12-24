"use client";

import React, { useEffect, useState } from "react";
import { getDisplayName } from "@/lib/profile";
import {
  getPeerReviewSummary,
  listMyPeerReviews,
  savePeerReview,
} from "@/lib/v3";
import type {
  PeerReviewSummary,
  ProjectMember,
  UserProfile,
} from "@/types/database";

export interface PeerReviewPanelProps {
  projectId: string;
  members: ProjectMember[];
  currentUserId: string | null;
  profilesMap: Record<string, UserProfile>;
}

interface ReviewDraft {
  score: number;
  comment: string;
}

const STARS = [1, 2, 3, 4, 5] as const;

export const PeerReviewPanel: React.FC<PeerReviewPanelProps> = ({
  projectId,
  members,
  currentUserId,
  profilesMap,
}) => {
  const [drafts, setDrafts] = useState<Record<string, ReviewDraft>>({});
  const [summaries, setSummaries] = useState<PeerReviewSummary[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const requestKey = `${projectId}:${currentUserId ?? "anon"}`;
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let cancelled = false;

    const loadData = async () => {
      try {
        const [myReviews, summaryList] = await Promise.all([
          currentUserId
            ? listMyPeerReviews(projectId, currentUserId)
            : Promise.resolve([]),
          getPeerReviewSummary(projectId),
        ]);
        if (cancelled) return;

        const nextDrafts: Record<string, ReviewDraft> = {};
        for (const r of myReviews) {
          nextDrafts[r.reviewee_id] = {
            score: r.score,
            comment: r.comment ?? "",
          };
        }

        setDrafts(nextDrafts);
        setSummaries(summaryList);
        setSavedIds({});
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : "Không thể tải dữ liệu đánh giá đồng đội."
        );
      } finally {
        if (!cancelled) {
          setLoadedKey(requestKey);
        }
      }
    };

    void loadData();

    return () => {
      cancelled = true;
    };
  }, [projectId, currentUserId, requestKey]);

  const otherMembers = members.filter((m) => m.user_id !== currentUserId);
  const summaryMap = new Map(summaries.map((s) => [s.reviewee_id, s]));

  const updateDraft = (revieweeId: string, patch: Partial<ReviewDraft>) => {
    setSavedIds((prev) => ({ ...prev, [revieweeId]: false }));
    setDrafts((prev) => {
      const current = prev[revieweeId] ?? { score: 5, comment: "" };
      return {
        ...prev,
        [revieweeId]: { ...current, ...patch },
      };
    });
  };

  const handleSave = async (revieweeId: string) => {
    if (!currentUserId || savingId) return;
    const draft = drafts[revieweeId] ?? { score: 5, comment: "" };
    if (draft.score < 1 || draft.score > 5) {
      setError("Vui lòng chọn từ 1 đến 5 sao.");
      return;
    }

    setSavingId(revieweeId);
    setError(null);
    try {
      await savePeerReview({
        project_id: projectId,
        reviewer_id: currentUserId,
        reviewee_id: revieweeId,
        score: draft.score,
        comment: draft.comment,
      });
      const updatedSummary = await getPeerReviewSummary(projectId);
      setSummaries(updatedSummary);
      setSavedIds((prev) => ({ ...prev, [revieweeId]: true }));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể lưu đánh giá."
      );
    } finally {
      setSavingId(null);
    }
  };

  const renderAvatar = (userId: string, displayName: string) => {
    const avatarUrl = profilesMap[userId]?.avatar_url?.trim() || "";
    const initial = displayName.charAt(0).toUpperCase() || "?";

    if (avatarUrl) {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={avatarUrl}
          alt={displayName}
          className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-slate-200"
        />
      );
    }

    return (
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">
        {initial}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Section 1: Đánh giá đồng đội (Ẩn danh) */}
      <section className="glass-surface rounded-2xl p-5">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            ⭐ Đánh giá đồng đội (Ẩn danh)
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Đánh giá của bạn được giữ ẩn danh — nhóm chỉ xem điểm trung bình.
          </p>
        </div>

        {error && (
          <p className="mt-3 text-xs font-medium text-rose-600">{error}</p>
        )}

        <div className="mt-4 space-y-3">
          {loading ? (
            <p className="py-4 text-center text-xs text-slate-500">
              Đang tải danh sách thành viên...
            </p>
          ) : !currentUserId ? (
            <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500">
              Vui lòng đăng nhập để gửi đánh giá đồng đội.
            </p>
          ) : otherMembers.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500">
              Chưa có đồng đội nào khác trong dự án để đánh giá.
            </p>
          ) : (
            otherMembers.map((member) => {
              const displayName = getDisplayName(
                profilesMap[member.user_id],
                member.user_email
              );
              const draft = drafts[member.user_id] ?? { score: 5, comment: "" };
              const isSaving = savingId === member.user_id;
              const isSaved = savedIds[member.user_id];

              return (
                <div
                  key={member.user_id}
                  className="rounded-xl border border-slate-200/80 bg-white/70 p-3.5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {renderAvatar(member.user_id, displayName)}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {displayName}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {member.user_email}
                        </p>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-1"
                      role="group"
                      aria-label={`Chọn số sao cho ${displayName}`}
                    >
                      {STARS.map((star) => {
                        const active = star <= draft.score;
                        return (
                          <button
                            key={star}
                            type="button"
                            onClick={() =>
                              updateDraft(member.user_id, { score: star })
                            }
                            aria-label={`Đánh giá ${star} sao`}
                            className={`rounded-lg px-1.5 py-1 text-lg leading-none transition cursor-pointer ${
                              active
                                ? "text-amber-400 hover:scale-110"
                                : "text-slate-300 hover:text-amber-300"
                            }`}
                          >
                            ★
                          </button>
                        );
                      })}
                      <span className="ml-1.5 text-xs font-semibold text-slate-700">
                        {draft.score}/5
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={draft.comment}
                      onChange={(e) =>
                        updateDraft(member.user_id, { comment: e.target.value })
                      }
                      placeholder="Nhận xét ngắn (không bắt buộc)..."
                      className="flex-1 rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSave(member.user_id)}
                      disabled={isSaving}
                      className="shrink-0 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
                    >
                      {isSaving ? "Đang lưu..." : "Lưu đánh giá"}
                    </button>
                  </div>

                  {isSaved && (
                    <p className="text-xs font-medium text-emerald-700">
                      ✓ Đã lưu đánh giá ẩn danh cho {displayName}.
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Section 2: Bảng điểm trung bình ẩn danh */}
      <section className="glass-surface rounded-2xl p-5">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            📊 Bảng điểm trung bình ẩn danh
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Tổng hợp điểm đánh giá trung bình của từng thành viên trong dự án.
          </p>
        </div>

        <div className="mt-4 space-y-2.5">
          {members.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500">
              Chưa có thành viên nào trong dự án.
            </p>
          ) : (
            members.map((member) => {
              const displayName = getDisplayName(
                profilesMap[member.user_id],
                member.user_email
              );
              const stats = summaryMap.get(member.user_id);
              const count = stats?.review_count ?? 0;
              const avgText =
                count > 0 && stats
                  ? `${stats.avg_score.toFixed(1)} / 5.0 ⭐`
                  : "Chưa có điểm";

              return (
                <div
                  key={member.user_id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white/70 px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {renderAvatar(member.user_id, displayName)}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {displayName}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {count > 0
                          ? `${count} lượt đánh giá`
                          : "Chưa có đánh giá"}
                      </p>
                    </div>
                  </div>

                  <span className="shrink-0 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800 ring-1 ring-inset ring-amber-500/25">
                    {avgText}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
};

export default PeerReviewPanel;
