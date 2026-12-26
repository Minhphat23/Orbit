"use client";

import React, { useEffect, useState } from "react";
import { Avatar } from "@/components/Avatar";
import {
  ORBIT_CHAT_THEMES,
  blockUser,
  getConversationAvatar,
  getConversationTitle,
  getMemberDisplayName,
  isConversationArchived,
  isConversationHidden,
  isConversationPinned,
  leaveConversation,
  listConversationMediaAndFiles,
  searchMessagesInConversation,
  toggleArchiveConversation,
  toggleConversationMute,
  toggleConversationPin,
  toggleHideConversation,
  toggleManualUnread,
  updateConversation,
  updateMemberNickname,
} from "@/lib/chat";
import {
  discoverUsers,
  inviteUserToConversation,
  listMyFriendships,
} from "@/lib/friends";
import {
  readChatFolders,
  toggleConversationInFolder,
  type ChatFolder,
} from "@/lib/chatFolders";
import { isConversationLocked, setConversationLocked } from "@/lib/chatLock";
import { hasPinEnabled } from "@/lib/pinLock";
import { formatFileSize, uploadOrbitImage } from "@/lib/media";
import type {
  Conversation,
  ConversationWithDetails,
  DiscoverableUser,
  Message,
} from "@/types/orbit";

interface ChatInfoPanelProps {
  conversation: ConversationWithDetails;
  userId: string;
  onClose: () => void;
  onUpdated: (updated?: Conversation) => void;
  onLeft: () => void;
  onImageClick?: (url: string) => void;
  onJumpToMessage?: (messageId: string) => void;
}

function formatSnippetTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
    });
  } catch {
    return "";
  }
}

export function ChatInfoPanel({
  conversation,
  userId,
  onClose,
  onUpdated,
  onLeft,
  onImageClick,
  onJumpToMessage,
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

  // Feature 1: Per-Conversation Mute
  const [muting, setMuting] = useState(false);
  const isMuted = Boolean(
    conversation.members.find((m) => m.user_id === userId)?.is_muted
  );

  // Feature 2: Search Messages Inside Conversation
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchState, setSearchState] = useState<{
    conversationId: string;
    results: Message[];
    searched: boolean;
  }>({
    conversationId: "",
    results: [],
    searched: false,
  });

  // Feature 3: Shared Media & Files Gallery
  const [mediaTab, setMediaTab] = useState<"images" | "files">("images");
  const [mediaState, setMediaState] = useState<{
    conversationId: string;
    images: string[];
    files: Message[];
  }>({
    conversationId: "",
    images: [],
    files: [],
  });

  // Feature 4: Member Nicknames
  const [editingNickUserId, setEditingNickUserId] = useState<string | null>(
    null
  );
  const [nickInput, setNickInput] = useState("");
  const [savingNick, setSavingNick] = useState(false);

  const [pinnedOverride, setPinnedOverride] = useState<boolean | null>(null);
  const [archivedOverride, setArchivedOverride] = useState<boolean | null>(null);
  const [hiddenOverride, setHiddenOverride] = useState<boolean | null>(null);
  const [locked, setLocked] = useState(() =>
    isConversationLocked(conversation.id)
  );
  const [folders, setFolders] = useState<ChatFolder[]>(() => readChatFolders());

  const isPinned = pinnedOverride ?? isConversationPinned(conversation, userId);
  const isArchived =
    archivedOverride ?? isConversationArchived(conversation, userId);
  const isHidden = hiddenOverride ?? isConversationHidden(conversation, userId);
  const otherMember = !conversation.is_group
    ? conversation.members.find((m) => m.user_id !== userId) ?? null
    : null;

  const handleTogglePin = async () => {
    const next = !isPinned;
    setPinnedOverride(next);
    await toggleConversationPin(conversation.id, userId, next);
    onUpdated();
    setStatus(next ? "Đã ghim đoạn chat lên đầu danh sách." : "Đã bỏ ghim đoạn chat.");
  };

  const handleMarkUnread = async () => {
    await toggleManualUnread(conversation.id, userId, true);
    onUpdated();
    setStatus("Đã đánh dấu chưa đọc.");
  };

  const handleToggleArchive = async () => {
    const next = !isArchived;
    setArchivedOverride(next);
    await toggleArchiveConversation(conversation.id, userId, next);
    onUpdated();
    setStatus(next ? "Đã chuyển vào kho Lưu trữ." : "Đã bỏ lưu trữ đoạn chat.");
  };

  const handleToggleHide = async () => {
    const next = !isHidden;
    setHiddenOverride(next);
    await toggleHideConversation(conversation.id, userId, next);
    onUpdated();
    setStatus(
      next
        ? "Đã ẩn cuộc trò chuyện (xem lại trong tab Lưu trữ)."
        : "Đã bỏ ẩn cuộc trò chuyện."
    );
  };

  const handleBlockOther = async () => {
    if (!otherMember) return;
    if (!confirm(`Bạn có chắc muốn chặn ${getMemberDisplayName(otherMember)}?`)) {
      return;
    }
    try {
      await blockUser(userId, otherMember.user_id);
      await toggleArchiveConversation(conversation.id, userId, true);
      setStatus("Đã chặn người dùng này. Bạn có thể bỏ chặn trong mục Mọi người.");
      onUpdated();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Không thể chặn người dùng.");
    }
  };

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

  useEffect(() => {
    let active = true;
    const targetId = conversation.id;

    const loadMedia = async () => {
      try {
        const res = await listConversationMediaAndFiles(targetId);
        if (!active) return;
        setMediaState({
          conversationId: targetId,
          images: res.images,
          files: res.files,
        });
      } catch {
        if (!active) return;
        setMediaState({
          conversationId: targetId,
          images: [],
          files: [],
        });
      }
    };

    void loadMedia();
    return () => {
      active = false;
    };
  }, [conversation.id]);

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

  const handleToggleMute = async () => {
    setMuting(true);
    setStatus(null);
    try {
      const nextMuted = !isMuted;
      await toggleConversationMute(conversation.id, userId, nextMuted);
      onUpdated();
      setStatus(
        nextMuted
          ? "Đã tắt thông báo đoạn chat này."
          : "Đã bật lại thông báo đoạn chat."
      );
    } catch (err) {
      setStatus(
        err instanceof Error ? err.message : "Không thể cập nhật thông báo."
      );
    } finally {
      setMuting(false);
    }
  };

  const handleSearchMessages = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      setSearchState({
        conversationId: conversation.id,
        results: [],
        searched: false,
      });
      return;
    }
    setSearching(true);
    setStatus(null);
    try {
      const results = await searchMessagesInConversation(conversation.id, q);
      setSearchState({
        conversationId: conversation.id,
        results,
        searched: true,
      });
    } catch (err) {
      setStatus(
        err instanceof Error ? err.message : "Không thể tìm kiếm tin nhắn."
      );
    } finally {
      setSearching(false);
    }
  };

  const handleClearSearch = () => {
    setSearchQuery("");
    setSearchState({
      conversationId: conversation.id,
      results: [],
      searched: false,
    });
  };

  const handleOpenNickEditor = (targetUserId: string, currentNick?: string) => {
    if (editingNickUserId === targetUserId) {
      setEditingNickUserId(null);
      setNickInput("");
      return;
    }
    setEditingNickUserId(targetUserId);
    setNickInput(currentNick || "");
  };

  const handleSaveNickname = async (targetUserId: string) => {
    setSavingNick(true);
    setStatus(null);
    try {
      await updateMemberNickname(conversation.id, targetUserId, nickInput);
      setEditingNickUserId(null);
      setNickInput("");
      onUpdated();
      setStatus("Đã cập nhật biệt danh.");
    } catch (err) {
      setStatus(
        err instanceof Error ? err.message : "Không thể lưu biệt danh."
      );
    } finally {
      setSavingNick(false);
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

  const isSearchActiveForConv = searchState.conversationId === conversation.id;
  const searchResults = isSearchActiveForConv ? searchState.results : [];
  const hasSearched = isSearchActiveForConv && searchState.searched;

  const loadingMedia = mediaState.conversationId !== conversation.id;
  const sharedImages = loadingMedia ? [] : mediaState.images;
  const sharedFiles = loadingMedia ? [] : mediaState.files;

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

        {/* Pin Conversation Toggle (works on mobile & PC) */}
        <div className="flex items-center justify-between rounded-xl border border-line bg-page px-3 py-2.5">
          <div className="min-w-0 pr-2">
            <p className="text-xs font-semibold text-ink">
              📌 Ghim lên đầu danh sách
            </p>
            <p className="text-[11px] text-muted">
              {isPinned
                ? "Đang ghim bạn bè / nhóm này ở trên cùng"
                : "Luôn giữ cuộc trò chuyện này ở đầu"}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isPinned}
            aria-label="Ghim đoạn chat"
            onClick={() => void handleTogglePin()}
            className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition ${
              isPinned ? "bg-cobalt" : "bg-line"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-surface transition ${
                isPinned ? "translate-x-5" : "translate-x-1"
              }`}
            />
          </button>
        </div>

        {/* Per-Conversation Mute Toggle */}
        <div className="flex items-center justify-between rounded-xl border border-line bg-page px-3 py-2.5">
          <div className="min-w-0 pr-2">
            <p className="text-xs font-semibold text-ink">Tắt thông báo</p>
            <p className="text-[11px] text-muted">
              {isMuted
                ? "Đang tắt chuông đoạn chat này"
                : "Đang nhận thông báo bình thường"}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isMuted}
            aria-label="Tắt thông báo"
            disabled={muting}
            onClick={handleToggleMute}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition disabled:opacity-60 ${
              isMuted
                ? "border-cobalt bg-cobalt"
                : "border-line bg-bubble-in"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-surface transition-transform ${
                isMuted ? "translate-x-5" : "translate-x-1"
              }`}
            />
          </button>
        </div>

        {/* Search Messages Inside Conversation */}
        <div className="space-y-2.5">
          <span className="block text-xs font-semibold text-muted">
            Tìm tin nhắn
          </span>
          <form onSubmit={handleSearchMessages} className="flex gap-1.5">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm trong đoạn chat..."
              className="min-w-0 flex-1 rounded-xl border border-line bg-page px-3 py-1.5 text-xs text-ink outline-none focus:border-cobalt"
            />
            <button
              type="submit"
              disabled={searching}
              className="shrink-0 rounded-xl bg-cobalt px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-cobalt-hover disabled:opacity-60"
            >
              {searching ? "..." : "Tìm"}
            </button>
            {(hasSearched || searchQuery) && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="shrink-0 rounded-xl border border-line bg-page px-2.5 py-1.5 text-xs font-medium text-muted transition hover:bg-bubble-in hover:text-ink"
              >
                Xóa
              </button>
            )}
          </form>

          {hasSearched && (
            <div className="space-y-1.5">
              {searchResults.length === 0 ? (
                <p className="rounded-xl border border-line bg-page px-3 py-2 text-xs text-muted">
                  Không tìm thấy tin nhắn phù hợp.
                </p>
              ) : (
                <div className="max-h-52 space-y-1.5 overflow-y-auto pr-0.5">
                  {searchResults.map((msg) => {
                    const senderMember = conversation.members.find(
                      (m) => m.user_id === msg.sender_id
                    );
                    const senderLabel = senderMember
                      ? getMemberDisplayName(senderMember)
                      : msg.sender_name || "Thành viên";
                    return (
                      <button
                        key={msg.id}
                        type="button"
                        onClick={() => onJumpToMessage?.(msg.id)}
                        disabled={!onJumpToMessage}
                        className={`w-full rounded-xl border border-line bg-page px-2.5 py-2 text-left transition ${
                          onJumpToMessage
                            ? "cursor-pointer hover:border-cobalt hover:bg-cobalt-tint"
                            : "cursor-default"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[11px] font-semibold text-cobalt">
                            {senderLabel}
                          </span>
                          <span className="shrink-0 text-[10px] text-muted">
                            {formatSnippetTime(msg.created_at)}
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-xs text-ink">
                          {msg.content}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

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

        {/* Shared Media & Files Gallery */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted">
              Kho ảnh &amp; Tệp
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-page p-1">
            <button
              type="button"
              onClick={() => setMediaTab("images")}
              className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                mediaTab === "images"
                  ? "bg-cobalt text-white"
                  : "text-muted hover:text-ink"
              }`}
            >
              Ảnh ({sharedImages.length})
            </button>
            <button
              type="button"
              onClick={() => setMediaTab("files")}
              className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                mediaTab === "files"
                  ? "bg-cobalt text-white"
                  : "text-muted hover:text-ink"
              }`}
            >
              Tệp ({sharedFiles.length})
            </button>
          </div>

          {loadingMedia ? (
            <p className="rounded-xl border border-line bg-page px-3 py-3 text-center text-xs text-muted">
              Đang tải...
            </p>
          ) : mediaTab === "images" ? (
            sharedImages.length === 0 ? (
              <p className="rounded-xl border border-line bg-page px-3 py-3 text-center text-xs text-muted">
                Chưa có ảnh nào được chia sẻ.
              </p>
            ) : (
              <div className="grid max-h-56 grid-cols-3 gap-1.5 overflow-y-auto pr-0.5">
                {sharedImages.map((url) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => onImageClick?.(url)}
                    className="group relative aspect-square overflow-hidden rounded-lg border border-line bg-page"
                    title="Xem ảnh"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={url}
                      alt="Ảnh chia sẻ"
                      loading="lazy"
                      className="h-full w-full object-cover transition group-hover:scale-105"
                    />
                  </button>
                ))}
              </div>
            )
          ) : sharedFiles.length === 0 ? (
            <p className="rounded-xl border border-line bg-page px-3 py-3 text-center text-xs text-muted">
              Chưa có tệp nào được chia sẻ.
            </p>
          ) : (
            <div className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
              {sharedFiles.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-line bg-page px-2.5 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-ink">
                      {m.file_name || "Tệp đính kèm"}
                    </p>
                    <p className="text-[11px] text-muted">
                      {formatFileSize(m.file_size) || "Tệp"}
                    </p>
                  </div>
                  <a
                    href={m.file_url}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-cobalt transition hover:bg-cobalt-tint"
                  >
                    Tải về
                  </a>
                </div>
              ))}
            </div>
          )}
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

        {/* Members & Nicknames */}
        <div className="space-y-2">
          <span className="block text-xs font-semibold text-muted">
            Thành viên ({conversation.members.length})
          </span>
          <div className="space-y-1.5">
            {conversation.members.map((m) => {
              const displayName = getMemberDisplayName(m);
              const originalName =
                m.username?.trim() || m.user_email?.split("@")[0] || "";
              const hasNickname = Boolean(m.nickname?.trim());
              const isEditingNick = editingNickUserId === m.user_id;

              return (
                <div
                  key={m.user_id}
                  className="rounded-xl border border-transparent px-2 py-1.5 transition hover:border-line hover:bg-page"
                >
                  <div className="flex items-center gap-2.5">
                    <Avatar src={m.avatar_url} name={displayName} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-ink">
                        {displayName}
                        {m.user_id === userId ? " (Bạn)" : ""}
                      </p>
                      {hasNickname && originalName && (
                        <p className="truncate text-[11px] text-muted">
                          {originalName}
                        </p>
                      )}
                      {m.role === "admin" && conversation.is_group && (
                        <p className="text-[11px] text-stone-blue">
                          Quản trị viên
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleOpenNickEditor(m.user_id, m.nickname)
                      }
                      className="shrink-0 rounded-lg border border-line bg-surface px-2 py-1 text-[11px] font-medium text-cobalt transition hover:bg-cobalt-tint"
                    >
                      {isEditingNick ? "Hủy" : "Đặt biệt danh"}
                    </button>
                  </div>

                  {isEditingNick && (
                    <div className="mt-2 flex gap-1.5">
                      <input
                        type="text"
                        value={nickInput}
                        onChange={(e) => setNickInput(e.target.value)}
                        placeholder="Nhập biệt danh..."
                        className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs text-ink outline-none focus:border-cobalt"
                      />
                      <button
                        type="button"
                        disabled={savingNick}
                        onClick={() => handleSaveNickname(m.user_id)}
                        className="shrink-0 rounded-lg bg-cobalt px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-cobalt-hover disabled:opacity-60"
                      >
                        {savingNick ? "..." : "Lưu"}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Privacy & Organization Actions */}
        <div className="space-y-2 border-t border-line pt-4">
          <button
            type="button"
            onClick={() => void handleMarkUnread()}
            className="w-full rounded-xl border border-line bg-page px-3 py-2 text-left text-xs font-medium text-ink transition hover:border-cobalt/40"
          >
            🔵 Đánh dấu chưa đọc
          </button>
          <button
            type="button"
            onClick={() => void handleToggleArchive()}
            className="w-full rounded-xl border border-line bg-page px-3 py-2 text-left text-xs font-medium text-ink transition hover:border-cobalt/40"
          >
            {isArchived ? "📂 Bỏ lưu trữ đoạn chat" : "📦 Lưu trữ đoạn chat"}
          </button>
          <button
            type="button"
            onClick={() => void handleToggleHide()}
            className="w-full rounded-xl border border-line bg-page px-3 py-2 text-left text-xs font-medium text-ink transition hover:border-cobalt/40"
          >
            {isHidden ? "👁️ Hiện lại cuộc trò chuyện" : "🙈 Ẩn cuộc trò chuyện"}
          </button>
          <button
            type="button"
            onClick={() => {
              if (!locked && !hasPinEnabled()) {
                setStatus(
                  "Hãy vào Cài đặt → Đặt mã PIN 4 số trước khi khóa riêng đoạn chat này."
                );
                return;
              }
              const next = !locked;
              setConversationLocked(conversation.id, next);
              setLocked(next);
              onUpdated();
              setStatus(
                next
                  ? "Đã khóa riêng đoạn chat này bằng mã PIN."
                  : "Đã bỏ khóa PIN đoạn chat."
              );
            }}
            className="w-full rounded-xl border border-line bg-page px-3 py-2 text-left text-xs font-medium text-ink transition hover:border-cobalt/40"
          >
            {locked ? "🔓 Bỏ khóa PIN đoạn chat" : "🔒 Khóa đoạn chat bằng PIN"}
          </button>

          {folders.length > 0 && (
            <div className="rounded-xl border border-line bg-page p-2.5">
              <p className="mb-1.5 text-[11px] font-semibold text-muted">
                📁 Thêm vào thư mục chat
              </p>
              <div className="flex flex-wrap gap-1.5">
                {folders.map((fld) => {
                  const active = fld.conversationIds.includes(conversation.id);
                  return (
                    <button
                      key={fld.id}
                      type="button"
                      onClick={() => {
                        const updated = toggleConversationInFolder(
                          fld.id,
                          conversation.id
                        );
                        setFolders(updated);
                        onUpdated();
                      }}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                        active
                          ? "bg-cobalt text-white"
                          : "border border-line bg-surface text-muted hover:text-ink"
                      }`}
                    >
                      {active ? "✓ " : ""}
                      {fld.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {otherMember && (
            <button
              type="button"
              onClick={() => void handleBlockOther()}
              className="w-full rounded-xl border px-3 py-2 text-left text-xs font-semibold transition"
              style={{
                borderColor: "var(--danger)",
                color: "var(--danger)",
                backgroundColor: "var(--danger-bg)",
              }}
            >
              🚫 Chặn {getMemberDisplayName(otherMember)}
            </button>
          )}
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
