"use client";

import React, { useEffect, useState } from "react";
import {
  applyCoLeaderVote,
  appointCoLeader,
  castCoLeaderVote,
  demoteCoLeader,
  listRoleVotes,
  transferLeadership,
} from "@/lib/collaboration";
import { getDisplayName } from "@/lib/profile";
import { playSuccess } from "@/lib/sounds";
import type {
  MemberRole,
  ProjectMember,
  RoleVote,
  UserProfile,
} from "@/types/database";

export interface RoleVotingModalProps {
  projectId: string;
  members: ProjectMember[];
  currentUserId: string | null;
  isLeader: boolean;
  profilesMap: Record<string, UserProfile>;
  onClose: () => void;
  onUpdated: () => void;
}

const ROLE_LABELS: Record<MemberRole, { label: string; className: string }> = {
  leader: {
    label: "Trưởng nhóm",
    className: "border-amber-200 bg-amber-50 text-amber-800",
  },
  co_leader: {
    label: "Phó nhóm",
    className: "border-indigo-200 bg-indigo-50 text-indigo-700",
  },
  member: {
    label: "Thành viên",
    className: "border-gray-200 bg-gray-100 text-gray-700",
  },
};

export const RoleVotingModal: React.FC<RoleVotingModalProps> = ({
  projectId,
  members,
  currentUserId,
  isLeader,
  profilesMap,
  onClose,
  onUpdated,
}) => {
  const [votes, setVotes] = useState<RoleVote[]>([]);
  const [loadedProjectId, setLoadedProjectId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loading = loadedProjectId !== projectId;

  const refreshVotes = async () => {
    const data = await listRoleVotes(projectId);
    setVotes(data);
  };

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const data = await listRoleVotes(projectId);
        if (cancelled) return;
        setVotes(data);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : "Không thể tải danh sách phiếu bầu."
        );
      } finally {
        if (!cancelled) {
          setLoadedProjectId(projectId);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const voteCounts = votes.reduce<Record<string, number>>((acc, vote) => {
    acc[vote.candidate_id] = (acc[vote.candidate_id] ?? 0) + 1;
    return acc;
  }, {});

  const myVoteCandidateId = currentUserId
    ? votes.find((v) => v.voter_id === currentUserId)?.candidate_id ?? null
    : null;

  const handleCastVote = async (candidateId: string, candidateName: string) => {
    if (!currentUserId || submitting) return;

    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      await castCoLeaderVote(projectId, currentUserId, candidateId);
      await refreshVotes();
      setSuccess(`Bạn đã bầu ${candidateName} làm Phó nhóm.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể ghi nhận phiếu bầu."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleApplyVote = async () => {
    if (submitting) return;

    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      await applyCoLeaderVote(projectId);
      await refreshVotes();
      setSuccess("Đã chốt kết quả bỏ phiếu Phó nhóm thành công.");
      onUpdated();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể chốt kết quả bỏ phiếu."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleAppoint = async (targetUserId: string, targetName: string) => {
    if (!isLeader || submitting) return;

    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      await appointCoLeader(projectId, targetUserId);
      setSuccess(`Đã chỉ định ${targetName} làm Phó nhóm.`);
      onUpdated();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể chỉ định Phó nhóm."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemote = async (targetUserId: string, targetName: string) => {
    if (!isLeader || submitting) return;

    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      await demoteCoLeader(projectId, targetUserId);
      setSuccess(`Đã chuyển ${targetName} về vai trò Thành viên.`);
      onUpdated();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể hạ vai trò Phó nhóm."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransferLeadership = async (
    targetUserId: string,
    targetName: string
  ) => {
    if (!isLeader || submitting) return;
    if (
      !window.confirm(
        `Bạn có chắc muốn nhượng quyền Trưởng nhóm cho ${targetName}? Bạn sẽ trở thành Thành viên.`
      )
    ) {
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      await transferLeadership(projectId, targetUserId);
      playSuccess();
      setSuccess(`Đã nhượng quyền Trưởng nhóm cho ${targetName}.`);
      onUpdated();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể nhượng quyền Trưởng nhóm."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="role-voting-title"
    >
      <div className="glass-surface max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2
              id="role-voting-title"
              className="text-lg font-semibold text-gray-900"
            >
              Bầu chọn & phân quyền Phó nhóm
            </h2>
            <p className="mt-0.5 text-xs text-gray-500">
              Thành viên bầu chọn ứng viên hoặc Trưởng nhóm có thể chỉ định trực
              tiếp Phó nhóm.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 disabled:opacity-50"
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}

        {success && (
          <div className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
            {success}
          </div>
        )}

        {loading ? (
          <p className="py-6 text-center text-sm text-gray-500">
            Đang tải dữ liệu bỏ phiếu...
          </p>
        ) : members.length === 0 ? (
          <p className="py-6 text-center text-sm text-gray-500">
            Nhóm chưa có thành viên nào.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {members.map((member) => {
              const profile = profilesMap[member.user_id];
              const displayName = getDisplayName(profile, member.user_email);
              const avatarUrl = profile?.avatar_url?.trim();
              const roleInfo = ROLE_LABELS[member.role];
              const isNonLeader = member.role !== "leader";
              const count = voteCounts[member.user_id] ?? 0;
              const isVotedByMe = myVoteCandidateId === member.user_id;

              return (
                <li
                  key={member.user_id}
                  className="flex flex-col gap-3 rounded-xl border border-white/60 bg-white/60 p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {avatarUrl ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={avatarUrl}
                          alt={displayName}
                          className="h-10 w-10 shrink-0 rounded-full border border-white object-cover"
                        />
                      </>
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">
                        {displayName.charAt(0).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-gray-900">
                          {displayName}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${roleInfo.className}`}
                        >
                          {roleInfo.label}
                        </span>
                        {isNonLeader && isVotedByMe && (
                          <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                            Đã bầu
                          </span>
                        )}
                      </div>

                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-gray-500">
                        {member.user_email && (
                          <span className="truncate">{member.user_email}</span>
                        )}
                        {isNonLeader && (
                          <span className="font-medium text-indigo-600">
                            {count} phiếu bầu
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {isNonLeader && (
                    <div className="flex shrink-0 flex-wrap items-center gap-2 self-end sm:self-center">
                      {currentUserId && member.user_id !== currentUserId ? (
                        <button
                          type="button"
                          onClick={() =>
                            handleCastVote(member.user_id, displayName)
                          }
                          disabled={submitting}
                          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                            isVotedByMe
                              ? "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                              : "border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                          }`}
                        >
                          Bầu làm Phó nhóm
                        </button>
                      ) : (
                        <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-500">
                          Không thể tự bầu
                        </span>
                      )}

                      {isLeader && member.role !== "co_leader" && (
                        <button
                          type="button"
                          onClick={() =>
                            handleAppoint(member.user_id, displayName)
                          }
                          disabled={submitting}
                          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Chỉ định Phó nhóm
                        </button>
                      )}

                      {isLeader && member.role === "co_leader" && (
                        <button
                          type="button"
                          onClick={() =>
                            handleDemote(member.user_id, displayName)
                          }
                          disabled={submitting}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                        >
                          Hạ xuống Thành viên
                        </button>
                      )}

                      {isLeader && (
                        <button
                          type="button"
                          onClick={() =>
                            handleTransferLeadership(
                              member.user_id,
                              displayName
                            )
                          }
                          disabled={submitting}
                          className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 transition hover:bg-amber-100 disabled:opacity-50"
                        >
                          👑 Nhượng Trưởng nhóm
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-gray-200/70 pt-4">
          <span className="text-xs text-gray-500">
            Tổng số phiếu đã ghi nhận: {votes.length}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-gray-200 bg-white/80 px-4 py-2 text-xs font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50"
            >
              Đóng
            </button>
            {isLeader && (
              <button
                type="button"
                onClick={handleApplyVote}
                disabled={submitting || loading || votes.length === 0}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? "Đang xử lý..." : "Chốt kết quả bỏ phiếu"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default RoleVotingModal;
