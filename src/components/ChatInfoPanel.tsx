"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  CHAT_WALLPAPERS,
  updateConversationMeta,
  type ConversationWithMembers,
} from "@/lib/chat";
import {
  discoverUsers,
  inviteUserToConversation,
  listMyFriendships,
} from "@/lib/friends";
import { uploadCompressedMedia } from "@/lib/media";
import { getDisplayName } from "@/lib/profile";
import type {
  Conversation,
  DiscoverableUser,
  ProjectWithProgress,
  UserProfile,
} from "@/types/database";

export interface ChatInfoPanelProps {
  conversation: ConversationWithMembers;
  userId: string;
  profilesMap: Record<string, UserProfile>;
  userProjects: ProjectWithProgress[];
  onUpdated: (updated?: Conversation) => void;
  onClose?: () => void;
}

export function ChatInfoPanel({
  conversation,
  userId,
  profilesMap,
  userProjects,
  onUpdated,
  onClose,
}: ChatInfoPanelProps) {
  const [nameDraft, setNameDraft] = useState<{
    convId: string;
    value: string;
  } | null>(null);
  const [busyTask, setBusyTask] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [acceptedFriends, setAcceptedFriends] = useState<DiscoverableUser[]>(
    []
  );
  const [friendsLoadedFor, setFriendsLoadedFor] = useState<string | null>(null);
  const [invitingUserId, setInvitingUserId] = useState<string | null>(null);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!conversation.is_group || !userId) return;
    let active = true;
    const loadKey = `${conversation.id}:${userId}`;

    Promise.all([listMyFriendships(userId), discoverUsers("")])
      .then(([friendships, users]) => {
        if (!active) return;
        const acceptedIds = new Set<string>();
        for (const f of friendships) {
          if (f.status !== "accepted") continue;
          const otherId =
            f.requester_id === userId ? f.addressee_id : f.requester_id;
          if (otherId) acceptedIds.add(otherId);
        }
        setAcceptedFriends(users.filter((u) => acceptedIds.has(u.user_id)));
      })
      .catch(() => {
        if (active) setAcceptedFriends([]);
      })
      .finally(() => {
        if (active) setFriendsLoadedFor(loadKey);
      });

    return () => {
      active = false;
    };
  }, [conversation.id, conversation.is_group, userId]);

  const showSuccess = (msg: string) => {
    setErrorMsg(null);
    setSuccessMsg(msg);
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => setSuccessMsg(null), 2600);
  };

  const showError = (err: unknown) => {
    setSuccessMsg(null);
    setErrorMsg(
      err instanceof Error ? err.message : "Đã xảy ra lỗi. Vui lòng thử lại."
    );
  };

  const otherMember = !conversation.is_group
    ? conversation.members.find((m) => m.user_id !== userId) ??
      conversation.members[0]
    : undefined;
  const otherProfile = otherMember
    ? profilesMap[otherMember.user_id]
    : undefined;

  const displayTitle = conversation.is_group
    ? conversation.name || "Nhóm chat"
    : conversation.name ||
      (otherMember
        ? getDisplayName(otherProfile, otherMember.user_email)
        : "Trò chuyện riêng");

  const displayAvatar =
    conversation.avatar_url ||
    (!conversation.is_group ? otherProfile?.avatar_url : "") ||
    "";

  const currentNameValue =
    nameDraft && nameDraft.convId === conversation.id
      ? nameDraft.value
      : conversation.name;

  const activeWallpaper = conversation.wallpaper || "default";
  const isBusy = busyTask !== null;

  const handleRenameGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = currentNameValue.trim();
    if (!trimmed) {
      showError(new Error("Tên nhóm không được để trống."));
      return;
    }
    if (trimmed === conversation.name.trim()) return;

    setBusyTask("Đang cập nhật tên nhóm...");
    setErrorMsg(null);
    try {
      const updated = await updateConversationMeta(conversation.id, {
        name: trimmed,
      });
      setNameDraft(null);
      onUpdated(updated);
      showSuccess("Đã đổi tên nhóm thành công.");
    } catch (err) {
      showError(err);
    } finally {
      setBusyTask(null);
    }
  };

  const handleUploadGroupAvatar = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setBusyTask("Đang tải ảnh đại diện nhóm...");
    setErrorMsg(null);
    try {
      const avatarUrl = await uploadCompressedMedia(
        userId,
        file,
        "group-avatar"
      );
      const updated = await updateConversationMeta(conversation.id, {
        avatar_url: avatarUrl,
      });
      onUpdated(updated);
      showSuccess("Đã cập nhật ảnh đại diện nhóm.");
    } catch (err) {
      showError(err);
    } finally {
      setBusyTask(null);
    }
  };

  const handleCopyInviteCode = async () => {
    if (!conversation.invite_code) return;
    try {
      await navigator.clipboard.writeText(conversation.invite_code);
      setCopiedCode(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedCode(false), 2000);
      showSuccess("Đã sao chép mã mời nhóm.");
    } catch {
      showError(new Error("Trình duyệt không hỗ trợ sao chép tự động."));
    }
  };

  const handleSelectWallpaper = async (wallpaperId: string) => {
    if (isBusy || activeWallpaper === wallpaperId) return;
    setBusyTask("Đang đổi ảnh nền...");
    setErrorMsg(null);
    try {
      const updated = await updateConversationMeta(conversation.id, {
        wallpaper: wallpaperId,
      });
      onUpdated(updated);
      showSuccess("Đã cập nhật ảnh nền khung chat.");
    } catch (err) {
      showError(err);
    } finally {
      setBusyTask(null);
    }
  };

  const handleUploadWallpaper = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setBusyTask("Đang tải ảnh nền riêng...");
    setErrorMsg(null);
    try {
      const url = await uploadCompressedMedia(userId, file, "chat-bg");
      const updated = await updateConversationMeta(conversation.id, {
        wallpaper: url,
      });
      onUpdated(updated);
      showSuccess("Đã cập nhật ảnh nền riêng.");
    } catch (err) {
      showError(err);
    } finally {
      setBusyTask(null);
    }
  };

  const handleProjectChange = async (
    e: React.ChangeEvent<HTMLSelectElement>
  ) => {
    const projectId = e.target.value || null;
    setBusyTask("Đang liên kết dự án...");
    setErrorMsg(null);
    try {
      const updated = await updateConversationMeta(conversation.id, {
        linked_project_id: projectId,
      });
      onUpdated(updated);
      showSuccess(
        projectId
          ? "Đã liên kết dự án Kabanio."
          : "Đã hủy liên kết dự án Kabanio."
      );
    } catch (err) {
      showError(err);
    } finally {
      setBusyTask(null);
    }
  };

  const linkedProjectExists = Boolean(
    conversation.linked_project_id &&
      userProjects.some((p) => p.id === conversation.linked_project_id)
  );

  const invitableFriends = useMemo(() => {
    const memberIds = new Set(conversation.members.map((m) => m.user_id));
    return acceptedFriends.filter((f) => !memberIds.has(f.user_id));
  }, [acceptedFriends, conversation.members]);

  const loadingFriends =
    conversation.is_group &&
    friendsLoadedFor !== `${conversation.id}:${userId}`;

  const handleInviteFriend = async (friend: DiscoverableUser) => {
    if (isBusy || invitingUserId) return;
    setInvitingUserId(friend.user_id);
    setErrorMsg(null);
    try {
      await inviteUserToConversation(conversation.id, friend.user_id);
      onUpdated();
      showSuccess(`Đã mời ${friend.username || friend.email} vào nhóm.`);
    } catch (err) {
      showError(err);
    } finally {
      setInvitingUserId(null);
    }
  };

  return (
    <aside
      aria-label="Thông tin cuộc trò chuyện"
      className="glass-surface flex h-full w-full flex-col overflow-y-auto rounded-2xl p-4 sm:p-5"
    >
      {/* Header */}
      <div className="mb-4 flex items-center justify-between gap-2 border-b border-[var(--surface-border)] pb-3">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">
          Thông tin đoạn chat
        </h2>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng bảng thông tin"
            className="rounded-lg px-2.5 py-1 text-sm text-[var(--text-muted)] transition hover:bg-black/5 hover:text-[var(--text-primary)]"
          >
            ✕
          </button>
        )}
      </div>

      {/* Status feedback */}
      {busyTask && (
        <div className="mb-3 rounded-xl border border-indigo-400/30 bg-indigo-500/10 px-3 py-2 text-xs font-medium text-indigo-600 dark:text-indigo-300">
          ⏳ {busyTask}
        </div>
      )}
      {errorMsg && (
        <div
          role="alert"
          className="mb-3 rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-600 dark:text-red-300"
        >
          ⚠️ {errorMsg}
        </div>
      )}
      {successMsg && !errorMsg && (
        <div
          role="status"
          className="mb-3 rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300"
        >
          ✓ {successMsg}
        </div>
      )}

      {/* 1. Avatar & Tên nhóm */}
      <section className="mb-5 flex flex-col items-center text-center">
        <div className="relative mb-3">
          {displayAvatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={displayAvatar}
              alt={displayTitle}
              className="h-20 w-20 rounded-full border-2 border-[var(--surface-border)] object-cover shadow-md"
            />
          ) : (
            <div className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-[var(--surface-border)] bg-gradient-to-br from-indigo-500 to-purple-500 text-2xl font-bold text-white shadow-md">
              {displayTitle.charAt(0).toUpperCase()}
            </div>
          )}
        </div>

        <p className="text-base font-semibold text-[var(--text-primary)]">
          {displayTitle}
        </p>
        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
          {conversation.is_group
            ? `Nhóm · ${conversation.members.length} thành viên`
            : otherMember?.user_email || "Nhắn tin trực tiếp"}
        </p>

        {conversation.is_group && (
          <div className="mt-3 w-full space-y-2.5">
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              onChange={handleUploadGroupAvatar}
              className="hidden"
            />
            <button
              type="button"
              disabled={isBusy}
              onClick={() => avatarInputRef.current?.click()}
              className="w-full rounded-xl border border-[var(--surface-border)] bg-[var(--surface-strong)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:opacity-90 disabled:opacity-50"
            >
              📷 Đổi ảnh đại diện nhóm
            </button>

            <form onSubmit={handleRenameGroup} className="flex gap-1.5">
              <input
                type="text"
                value={currentNameValue}
                onChange={(e) =>
                  setNameDraft({
                    convId: conversation.id,
                    value: e.target.value,
                  })
                }
                placeholder="Nhập tên nhóm..."
                disabled={isBusy}
                maxLength={80}
                className="min-w-0 flex-1 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-strong)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)] disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={
                  isBusy ||
                  !currentNameValue.trim() ||
                  currentNameValue.trim() === conversation.name.trim()
                }
                className="shrink-0 rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white transition hover:opacity-90 disabled:opacity-45"
              >
                Lưu tên
              </button>
            </form>
          </div>
        )}
      </section>

      {/* 2. Mã mời nhóm chat */}
      {conversation.is_group && conversation.invite_code && (
        <section className="mb-5 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-strong)] p-3">
          <div className="mb-1.5 text-xs font-semibold text-[var(--text-secondary)]">
            Mã mời nhóm chat
          </div>
          <div className="flex items-center justify-between gap-2">
            <code className="rounded-lg bg-black/5 px-2.5 py-1 font-mono text-sm font-bold tracking-widest text-[var(--text-primary)] dark:bg-white/10">
              {conversation.invite_code}
            </code>
            <button
              type="button"
              onClick={handleCopyInviteCode}
              className="rounded-lg border border-[var(--surface-border)] px-2.5 py-1 text-xs font-medium text-[var(--accent)] transition hover:bg-black/5"
            >
              {copiedCode ? "Đã sao chép" : "Sao chép mã"}
            </button>
          </div>
        </section>
      )}

      {/* 3. Ảnh nền khung chat */}
      <section className="mb-5">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Ảnh nền khung chat
          </h3>
          {activeWallpaper.startsWith("http") && (
            <span className="text-[11px] font-medium text-[var(--accent)]">
              Đang dùng ảnh riêng
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2">
          {CHAT_WALLPAPERS.map((wp) => {
            const isSelected = activeWallpaper === wp.id;
            return (
              <button
                key={wp.id}
                type="button"
                disabled={isBusy}
                onClick={() => handleSelectWallpaper(wp.id)}
                className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-left text-xs transition disabled:opacity-50 ${
                  isSelected
                    ? "border-[var(--accent)] bg-[var(--surface-strong)] font-semibold text-[var(--text-primary)] ring-1 ring-[var(--accent)]"
                    : "border-[var(--surface-border)] bg-[var(--surface-strong)] text-[var(--text-secondary)] hover:opacity-90"
                }`}
              >
                <span
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15"
                  style={{
                    background:
                      wp.css === "transparent"
                        ? "rgba(148, 163, 184, 0.25)"
                        : wp.css,
                  }}
                />
                <span className="truncate">{wp.label}</span>
              </button>
            );
          })}
        </div>

        <input
          ref={wallpaperInputRef}
          type="file"
          accept="image/*"
          onChange={handleUploadWallpaper}
          className="hidden"
        />
        <button
          type="button"
          disabled={isBusy}
          onClick={() => wallpaperInputRef.current?.click()}
          className="mt-2.5 w-full rounded-xl border border-dashed border-[var(--surface-border)] bg-[var(--surface-strong)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
        >
          🖼️ Tải ảnh nền riêng
        </button>
      </section>

      {/* 4. Liên kết Dự án Kabanio */}
      <section className="mb-5">
        <label
          htmlFor="linked-kabanio-project"
          className="mb-2 block text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]"
        >
          Liên kết Dự án Kabanio
        </label>
        <select
          id="linked-kabanio-project"
          value={conversation.linked_project_id ?? ""}
          onChange={handleProjectChange}
          disabled={isBusy}
          className="w-full rounded-xl border border-[var(--surface-border)] bg-[var(--surface-strong)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)] disabled:opacity-50"
        >
          <option value="">— Không liên kết dự án —</option>
          {userProjects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name} ({project.progress}%)
            </option>
          ))}
          {conversation.linked_project_id && !linkedProjectExists && (
            <option value={conversation.linked_project_id}>
              Dự án đã liên kết
            </option>
          )}
        </select>

        {conversation.linked_project_id && (
          <Link
            href={`/projects/${conversation.linked_project_id}`}
            className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90"
          >
            📋 Mở bảng việc Kabanio
          </Link>
        )}
      </section>

      {/* 5. + Mời bạn bè vào nhóm */}
      {conversation.is_group && (
        <section className="mb-5">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            + Mời bạn bè vào nhóm
          </h3>
          {loadingFriends ? (
            <p className="rounded-xl border border-[var(--surface-border)] bg-[var(--surface-strong)] px-3 py-2 text-xs text-[var(--text-muted)]">
              Đang tải danh sách bạn bè...
            </p>
          ) : invitableFriends.length === 0 ? (
            <p className="rounded-xl border border-[var(--surface-border)] bg-[var(--surface-strong)] px-3 py-2 text-xs text-[var(--text-muted)]">
              Không còn bạn bè nào chưa vào nhóm.
            </p>
          ) : (
            <ul className="max-h-48 space-y-1.5 overflow-y-auto pr-0.5">
              {invitableFriends.map((friend) => {
                const friendName = friend.username || friend.email || "Bạn bè";
                const isInviting = invitingUserId === friend.user_id;
                return (
                  <li
                    key={friend.user_id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-strong)] px-2.5 py-1.5"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {friend.avatar_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={friend.avatar_url}
                          alt={friendName}
                          className="h-7 w-7 shrink-0 rounded-full object-cover"
                        />
                      ) : (
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-[11px] font-bold text-[var(--accent)]">
                          {friendName.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                          {friendName}
                        </p>
                        {friend.email && (
                          <p className="truncate text-[10px] text-[var(--text-muted)]">
                            {friend.email}
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isBusy || invitingUserId !== null}
                      onClick={() => void handleInviteFriend(friend)}
                      className="shrink-0 rounded-lg bg-[var(--accent)] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                    >
                      {isInviting ? "..." : "Mời"}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* 6. Thành viên */}
      <section>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Thành viên ({conversation.members.length})
        </h3>
        <ul className="space-y-2">
          {conversation.members.map((member) => {
            const profile = profilesMap[member.user_id];
            const memberName = getDisplayName(profile, member.user_email);
            const avatarUrl = profile?.avatar_url;
            const isMe = member.user_id === userId;

            return (
              <li
                key={member.user_id}
                className="flex items-center justify-between gap-2.5 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-strong)] px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={avatarUrl}
                      alt={memberName}
                      className="h-8 w-8 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-xs font-bold text-[var(--accent)]">
                      {memberName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                      {memberName}
                      {isMe ? " (Bạn)" : ""}
                    </p>
                    {member.user_email && (
                      <p className="truncate text-[11px] text-[var(--text-muted)]">
                        {member.user_email}
                      </p>
                    )}
                  </div>
                </div>

                {conversation.is_group && member.role === "admin" && (
                  <span className="shrink-0 rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                    Quản trị
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </aside>
  );
}

export default ChatInfoPanel;
