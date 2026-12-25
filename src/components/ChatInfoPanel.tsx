"use client";

import React, { useEffect, useState } from "react";
import { Avatar } from "@/components/Avatar";
import {
  ORBIT_CHAT_THEMES,
  getConversationAvatar,
  getConversationTitle,
  leaveConversation,
  updateConversation,
} from "@/lib/chat";
import {
  discoverUsers,
  inviteUserToConversation,
  listMyFriendships,
} from "@/lib/friends";
import { uploadOrbitImage } from "@/lib/media";
import type {
  Conversation,
  ConversationWithDetails,
  DiscoverableUser,
} from "@/types/orbit";

interface ChatInfoPanelProps {
  conversation: ConversationWithDetails;
  userId: string;
  onClose: () => void;
  onUpdated: (updated?: Conversation) => void;
  onLeft: () => void;
}

export function ChatInfoPanel({
  conversation,
  userId,
  onClose,
  onUpdated,
  onLeft,
}: ChatInfoPanelProps) {
  const [groupName, setGroupName] = useState(conversation.name || "");
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingBg, setUploadingBg] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [invitableFriends, setInvitableFriends] = useState<DiscoverableUser[]>(
    []
  );
  const [invitingId, setInvitingId] = useState<string | null>(null);

  const title = getConversationTitle(conversation, userId);
  const avatarUrl = getConversationAvatar(conversation, userId);

  useEffect(() => {
    let active = true;
    if (!conversation.is_group) return;

    const loadFriends = async () => {
      try {
        const [friendships, users] = await Promise.all([
          listMyFriendships(userId),
          discoverUsers(""),
        ]);
        if (!active) return;

        const acceptedIds = new Set<string>();
        for (const f of friendships) {
          if (f.status === "accepted") {
            acceptedIds.add(
              f.requester_id === userId ? f.addressee_id : f.requester_id
            );
          }
        }
        const existingMembers = new Set(
          conversation.members.map((m) => m.user_id)
        );
        setInvitableFriends(
          users.filter(
            (u) => acceptedIds.has(u.user_id) && !existingMembers.has(u.user_id)
          )
        );
      } catch {
        // ignore if friendships cannot load
      }
    };

    void loadFriends();
    return () => {
      active = false;
    };
  }, [conversation.id, conversation.is_group, conversation.members, userId]);

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    setSaving(true);
    setStatus(null);
    try {
      const updated = await updateConversation(conversation.id, {
        name: groupName.trim(),
      });
      onUpdated(updated);
      setStatus("Đã cập nhật tên nhóm.");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Lỗi cập nhật tên.");
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingAvatar(true);
    setStatus(null);
    try {
      const url = await uploadOrbitImage(userId, "avatars", file);
      const updated = await updateConversation(conversation.id, {
        avatar_url: url,
      });
      onUpdated(updated);
      setStatus("Đã đổi ảnh nhóm.");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Không thể tải ảnh lên.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleThemeSelect = async (themeId: string) => {
    setStatus(null);
    try {
      const updated = await updateConversation(conversation.id, {
        wallpaper: themeId,
      });
      onUpdated(updated);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Lỗi đổi nền chat.");
    }
  };

  const handleCustomBg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingBg(true);
    setStatus(null);
    try {
      const url = await uploadOrbitImage(userId, "backgrounds", file);
      const updated = await updateConversation(conversation.id, {
        wallpaper: url,
      });
      onUpdated(updated);
      setStatus("Đã đổi ảnh nền khung chat.");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Không thể tải ảnh nền.");
    } finally {
      setUploadingBg(false);
    }
  };

  const handleInviteFriend = async (friendId: string) => {
    setInvitingId(friendId);
    setStatus(null);
    try {
      await inviteUserToConversation(conversation.id, friendId);
      setInvitableFriends((prev) => prev.filter((u) => u.user_id !== friendId));
      onUpdated();
      setStatus("Đã thêm thành viên vào nhóm.");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Không thể mời bạn.");
    } finally {
      setInvitingId(null);
    }
  };

  const handleLeave = async () => {
    if (!confirm("Bạn có chắc muốn rời khỏi cuộc trò chuyện này?")) return;
    try {
      await leaveConversation(conversation.id, userId);
      onLeft();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Không thể rời nhóm.");
    }
  };

  return (
    <aside className="flex h-full w-full flex-col border-l border-line bg-surface md:w-[300px] lg:w-[320px]">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-line px-4">
        <h2 className="text-sm font-semibold text-ink">Thông tin đoạn chat</h2>
        <button
          type="button"
          onClick={onClose}
          className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition hover:bg-bubble-in hover:text-ink"
          aria-label="Đóng thông tin"
        >
          ✕
        </button>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto p-4">
        {/* Identity */}
        <div className="flex flex-col items-center text-center">
          <Avatar src={avatarUrl} name={title} size="xl" />
          <h3 className="mt-3 text-base font-semibold text-ink">{title}</h3>
          <p className="text-xs text-muted">
            {conversation.is_group
              ? `${conversation.members.length} thành viên`
              : "Trò chuyện trực tiếp"}
          </p>
          {conversation.is_group && (
            <label className="mt-2.5 cursor-pointer rounded-full border border-line bg-page px-3 py-1 text-xs font-medium text-cobalt transition hover:bg-cobalt-tint">
              {uploadingAvatar ? "Đang tải..." : "Đổi ảnh nhóm"}
              <input
                type="file"
                accept="image/*"
                onChange={handleAvatarUpload}
                className="hidden"
                disabled={uploadingAvatar}
              />
            </label>
          )}
        </div>

        {status && (
          <p className="rounded-xl border border-line bg-cobalt-tint px-3 py-2 text-center text-xs font-medium text-cobalt">
            {status}
          </p>
        )}

        {/* Rename Group */}
        {conversation.is_group && (
          <form onSubmit={handleSaveName} className="space-y-2">
            <label className="block text-xs font-semibold text-muted">
              Tên nhóm
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Nhập tên nhóm..."
                className="min-w-0 flex-1 rounded-xl border border-line bg-page px-3 py-1.5 text-xs text-ink outline-none focus:border-cobalt"
              />
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-cobalt px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-cobalt-hover disabled:opacity-60"
              >
                Lưu
              </button>
            </div>
          </form>
        )}

        {/* Chat Background */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted">
              Nền khung chat
            </span>
            <label className="cursor-pointer text-xs font-semibold text-cobalt hover:underline">
              {uploadingBg ? "Đang tải..." : "Tải ảnh lên"}
              <input
                type="file"
                accept="image/*"
                onChange={handleCustomBg}
                className="hidden"
                disabled={uploadingBg}
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {ORBIT_CHAT_THEMES.map((preset) => {
              const currentBg = conversation.wallpaper || "default";
              const active =
                currentBg === preset.id ||
                (preset.id === "default" && currentBg === "porcelain");
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleThemeSelect(preset.id)}
                  className={`rounded-xl border px-2.5 py-2 text-left text-xs font-medium transition ${
                    active
                      ? "border-cobalt bg-cobalt-tint text-cobalt"
                      : "border-line bg-page text-ink hover:border-cobalt/40"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Invite Friends directly */}
        {conversation.is_group && (
          <div className="space-y-2.5">
            <span className="block text-xs font-semibold text-muted">
              Mời bạn bè vào nhóm
            </span>
            {invitableFriends.length === 0 ? (
              <p className="rounded-xl border border-line bg-page px-3 py-2.5 text-xs text-muted">
                Chưa có thêm bạn bè nào ngoài nhóm. Kết bạn ở mục{" "}
                <strong className="text-ink">Mọi người</strong> để mời nhanh.
              </p>
            ) : (
              <div className="space-y-2">
                {invitableFriends.map((friend) => (
                  <div
                    key={friend.user_id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-line bg-page px-2.5 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Avatar
                        src={friend.avatar_url}
                        name={friend.username}
                        size="sm"
                      />
                      <span className="truncate text-xs font-medium text-ink">
                        {friend.username}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={invitingId === friend.user_id}
                      onClick={() => handleInviteFriend(friend.user_id)}
                      className="shrink-0 rounded-full bg-cobalt px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-cobalt-hover disabled:opacity-60"
                    >
                      {invitingId === friend.user_id ? "..." : "Mời"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Members */}
        <div className="space-y-2">
          <span className="block text-xs font-semibold text-muted">
            Thành viên ({conversation.members.length})
          </span>
          <div className="space-y-1.5">
            {conversation.members.map((m) => {
              const memberLabel =
                m.username?.trim() ||
                m.user_email?.split("@")[0] ||
                "Thành viên Orbit";
              return (
                <div
                  key={m.user_id}
                  className="flex items-center gap-2.5 rounded-xl px-2 py-1.5"
                >
                  <Avatar src={m.avatar_url} name={memberLabel} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-ink">
                      {memberLabel}
                      {m.user_id === userId ? " (Bạn)" : ""}
                    </p>
                    {m.role === "admin" && conversation.is_group && (
                      <p className="text-[11px] text-stone-blue">
                        Quản trị viên
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Leave Group */}
        {conversation.is_group && (
          <button
            type="button"
            onClick={handleLeave}
            className="w-full rounded-xl border px-3 py-2 text-xs font-semibold transition"
            style={{
              borderColor: "var(--danger)",
              color: "var(--danger)",
              backgroundColor: "var(--danger-bg)",
            }}
          >
            Rời khỏi nhóm
          </button>
        )}
      </div>
    </aside>
  );
}
