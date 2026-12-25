"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Avatar } from "@/components/Avatar";
import { MyQrModal } from "@/components/MyQrModal";
import { useOrbit } from "@/components/ThemeProvider";
import { listBlockedUsers, unblockUser } from "@/lib/chat";
import {
  acceptFriendRequest,
  discoverUsers,
  listMyFriendships,
  removeFriendship,
  sendFriendRequest,
  startDirectChatById,
} from "@/lib/friends";
import { getDisplayName } from "@/lib/profile";
import { playClickSound, playSendSound } from "@/lib/sounds";
import type {
  BlockedUser,
  DiscoverableUser,
  Friendship,
} from "@/types/orbit";

type PeopleTab = "friends" | "requests" | "discover" | "blocked";

function PeoplePageFallback() {
  return (
    <main className="h-full w-full overflow-y-auto bg-page px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="flex items-center justify-between">
          <div className="space-y-1.5">
            <div className="h-7 w-32 animate-pulse rounded-xl bg-bubble-in" />
            <div className="h-3.5 w-56 animate-pulse rounded-lg bg-bubble-in" />
          </div>
          <div className="flex gap-2">
            <div className="h-8 w-20 animate-pulse rounded-full bg-cobalt-tint" />
            <div className="h-8 w-20 animate-pulse rounded-full bg-surface border border-line" />
          </div>
        </div>
        <div className="h-10 w-full animate-pulse rounded-full border border-line bg-surface" />
        <div className="space-y-2.5">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-18 animate-pulse rounded-2xl border border-line bg-surface"
            />
          ))}
        </div>
      </div>
    </main>
  );
}

function PeoplePageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { userId, userEmail, profile } = useOrbit();

  const [tab, setTab] = useState<PeopleTab>("friends");
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<DiscoverableUser[]>([]);
  const [directory, setDirectory] = useState<DiscoverableUser[]>([]);
  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [dismissedAddId, setDismissedAddId] = useState<string | null>(null);

  const displayName = getDisplayName(profile, userEmail);
  const rawAddParam = searchParams.get("add")?.trim() || null;
  const addTargetId =
    rawAddParam &&
    userId &&
    rawAddParam !== userId &&
    rawAddParam !== dismissedAddId
      ? rawAddParam
      : null;

  const loadData = useCallback(
    async (searchText: string) => {
      if (!userId) return;
      try {
        const [fList, uList, allList, bList] = await Promise.all([
          listMyFriendships(userId),
          discoverUsers(searchText),
          searchText.trim() ? discoverUsers("") : Promise.resolve(null),
          listBlockedUsers(userId),
        ]);
        setFriendships(fList);
        setUsers(uList);
        setDirectory(allList ?? uList);
        setBlockedUsers(bList);
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Không thể tải danh sách bạn bè."
        );
      } finally {
        setLoading(false);
      }
    },
    [userId]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData(query);
    }, 220);
    return () => clearTimeout(timer);
  }, [query, loadData]);

  const userMap = useMemo(() => {
    const map = new Map<string, DiscoverableUser>();
    for (const u of directory) map.set(u.user_id, u);
    for (const u of users) map.set(u.user_id, u);
    return map;
  }, [directory, users]);

  const blockedIdSet = useMemo(
    () => new Set(blockedUsers.map((b) => b.blocked_id)),
    [blockedUsers]
  );

  const acceptedFriends = useMemo(() => {
    if (!userId) return [];
    return friendships
      .filter((f) => f.status === "accepted")
      .map((f) => {
        const otherId =
          f.requester_id === userId ? f.addressee_id : f.requester_id;
        return { friendship: f, user: userMap.get(otherId), otherId };
      })
      .filter((item) => Boolean(item.user));
  }, [friendships, userMap, userId]);

  const incomingRequests = useMemo(
    () =>
      friendships
        .filter((f) => f.status === "pending" && f.addressee_id === userId)
        .map((f) => ({ friendship: f, user: userMap.get(f.requester_id) })),
    [friendships, userMap, userId]
  );

  const outgoingRequests = useMemo(
    () =>
      friendships
        .filter((f) => f.status === "pending" && f.requester_id === userId)
        .map((f) => ({ friendship: f, user: userMap.get(f.addressee_id) })),
    [friendships, userMap, userId]
  );

  const suggestions = useMemo(() => {
    if (!userId) return [];
    const connected = new Set<string>([userId]);
    for (const f of friendships) {
      connected.add(f.requester_id);
      connected.add(f.addressee_id);
    }
    for (const blockedId of blockedIdSet) {
      connected.add(blockedId);
    }
    return users.filter((u) => !connected.has(u.user_id));
  }, [users, friendships, blockedIdSet, userId]);

  const blockedList = useMemo(
    () =>
      blockedUsers.map((record) => ({
        record,
        user: userMap.get(record.blocked_id),
      })),
    [blockedUsers, userMap]
  );

  const qrTargetInfo = useMemo(() => {
    if (!addTargetId || !userId) return null;
    const targetUser = userMap.get(addTargetId) ?? null;
    const existingFriendship =
      friendships.find(
        (f) =>
          (f.requester_id === userId && f.addressee_id === addTargetId) ||
          (f.addressee_id === userId && f.requester_id === addTargetId)
      ) ?? null;
    const isBlocked = blockedIdSet.has(addTargetId);
    return {
      targetId: addTargetId,
      user: targetUser,
      friendship: existingFriendship,
      isBlocked,
    };
  }, [addTargetId, userId, userMap, friendships, blockedIdSet]);

  const handleMessage = async (targetUserId: string) => {
    setBusyId(targetUserId);
    try {
      const convId = await startDirectChatById(targetUserId);
      router.push(`/chat?c=${convId}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể mở cuộc trò chuyện."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleAddFriend = async (targetUserId: string) => {
    if (!userId) return;
    setBusyId(targetUserId);
    try {
      const created = await sendFriendRequest(userId, targetUserId);
      playClickSound();
      setFriendships((prev) => [created, ...prev]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể gửi lời mời kết bạn."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleAccept = async (friendshipId: string) => {
    setBusyId(friendshipId);
    try {
      const updated = await acceptFriendRequest(friendshipId);
      playSendSound();
      setFriendships((prev) =>
        prev.map((f) => (f.id === friendshipId ? updated : f))
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể xác nhận lời mời."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (friendshipId: string) => {
    setBusyId(friendshipId);
    try {
      await removeFriendship(friendshipId);
      setFriendships((prev) => prev.filter((f) => f.id !== friendshipId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Thao tác thất bại.");
    } finally {
      setBusyId(null);
    }
  };

  const handleUnblock = async (blockedId: string) => {
    if (!userId) return;
    setBusyId(blockedId);
    try {
      await unblockUser(userId, blockedId);
      playClickSound();
      setBlockedUsers((prev) => prev.filter((b) => b.blocked_id !== blockedId));
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể bỏ chặn người dùng."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDismissQrCard = () => {
    if (addTargetId) {
      setDismissedAddId(addTargetId);
    }
    router.replace("/people");
  };

  if (!userId) return null;

  return (
    <main className="h-full w-full overflow-y-auto bg-page px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-2xl space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              Mọi người
            </h1>
            <p className="text-xs text-muted">
              Kết bạn trực tiếp và bắt đầu trò chuyện trên Orbit.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                playClickSound();
                setQrOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-cobalt/20 bg-cobalt-tint px-3.5 py-1.5 text-xs font-semibold text-cobalt transition hover:bg-cobalt hover:text-white"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-3.5 w-3.5"
                aria-hidden="true"
              >
                <rect x="3" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="3" width="7" height="7" rx="1" />
                <rect x="3" y="14" width="7" height="7" rx="1" />
                <path d="M14 14h3v3h-3z" />
                <path d="M17 17h4v4h-4z" />
                <path d="M14 21h1" />
                <path d="M21 14v1" />
              </svg>
              Mã QR
            </button>
            <button
              type="button"
              onClick={() => void loadData(query)}
              className="rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-medium text-muted transition hover:text-cobalt"
            >
              Làm mới
            </button>
          </div>
        </header>

        {/* QR Code Deep-Link Auto-Add Highlight Card */}
        {qrTargetInfo && (
          <section
            aria-label="Kết nối qua mã QR"
            className="rounded-3xl border border-cobalt/30 bg-surface p-4 shadow-sm"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-cobalt-tint px-3 py-1 text-[11px] font-semibold text-cobalt">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-3 w-3"
                  aria-hidden="true"
                >
                  <rect x="3" y="3" width="7" height="7" rx="1" />
                  <rect x="14" y="3" width="7" height="7" rx="1" />
                  <rect x="3" y="14" width="7" height="7" rx="1" />
                  <path d="M14 14h7v7h-7z" />
                </svg>
                Kết nối qua mã QR
              </span>
              <button
                type="button"
                onClick={handleDismissQrCard}
                className="rounded-full px-2 py-0.5 text-xs font-medium text-muted transition hover:bg-bubble-in hover:text-ink"
                aria-label="Đóng thẻ kết nối QR"
              >
                Đóng
              </button>
            </div>

            {loading && !qrTargetInfo.user ? (
              <div className="h-14 animate-pulse rounded-2xl bg-bubble-in" />
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar
                    src={qrTargetInfo.user?.avatar_url}
                    name={qrTargetInfo.user?.username || "Người dùng Orbit"}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-base font-bold text-ink">
                      {qrTargetInfo.user?.username || "Người dùng Orbit"}
                    </p>
                    <p className="truncate text-xs text-muted">
                      {qrTargetInfo.user?.email || "Tìm thấy qua liên kết QR"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {qrTargetInfo.isBlocked ? (
                    <button
                      type="button"
                      disabled={busyId === qrTargetInfo.targetId}
                      onClick={() => handleUnblock(qrTargetInfo.targetId)}
                      className="rounded-full border border-line bg-page px-4 py-2 text-xs font-semibold text-ink transition hover:border-cobalt/40 hover:text-cobalt disabled:opacity-60"
                    >
                      Bỏ chặn
                    </button>
                  ) : (
                    <>
                      {!qrTargetInfo.friendship && (
                        <button
                          type="button"
                          disabled={busyId === qrTargetInfo.targetId}
                          onClick={() => handleAddFriend(qrTargetInfo.targetId)}
                          className="rounded-full bg-cobalt px-4 py-2 text-xs font-semibold text-white transition hover:bg-cobalt-hover disabled:opacity-60"
                        >
                          Thêm bạn bè
                        </button>
                      )}
                      {qrTargetInfo.friendship?.status === "pending" &&
                        qrTargetInfo.friendship.addressee_id === userId && (
                          <button
                            type="button"
                            disabled={busyId === qrTargetInfo.friendship.id}
                            onClick={() =>
                              handleAccept(qrTargetInfo.friendship!.id)
                            }
                            className="rounded-full bg-cobalt px-4 py-2 text-xs font-semibold text-white transition hover:bg-cobalt-hover disabled:opacity-60"
                          >
                            Xác nhận kết bạn
                          </button>
                        )}
                      {qrTargetInfo.friendship?.status === "pending" &&
                        qrTargetInfo.friendship.requester_id === userId && (
                          <span className="rounded-full bg-bubble-in px-3.5 py-2 text-xs font-semibold text-cobalt">
                            Đã gửi lời mời
                          </span>
                        )}
                      {qrTargetInfo.friendship?.status === "accepted" && (
                        <span className="rounded-full bg-cobalt-tint px-3.5 py-2 text-xs font-semibold text-cobalt">
                          Đã là bạn bè
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={busyId === qrTargetInfo.targetId}
                        onClick={() => handleMessage(qrTargetInfo.targetId)}
                        className="rounded-full border border-line bg-page px-4 py-2 text-xs font-semibold text-ink transition hover:border-cobalt/40 hover:text-cobalt disabled:opacity-60"
                      >
                        Nhắn tin ngay
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </section>
        )}

        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Tìm theo tên hoặc email..."
          className="w-full rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-ink placeholder:text-muted outline-none transition focus:border-cobalt"
        />

        {/* Pill Tabs */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab("friends")}
            className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
              tab === "friends"
                ? "bg-cobalt text-white"
                : "border border-line bg-surface text-muted hover:text-ink"
            }`}
          >
            Bạn bè ({acceptedFriends.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("requests")}
            className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
              tab === "requests"
                ? "bg-cobalt text-white"
                : "border border-line bg-surface text-muted hover:text-ink"
            }`}
          >
            Lời mời ({incomingRequests.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("discover")}
            className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
              tab === "discover"
                ? "bg-cobalt text-white"
                : "border border-line bg-surface text-muted hover:text-ink"
            }`}
          >
            Gợi ý ({suggestions.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("blocked")}
            className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
              tab === "blocked"
                ? "bg-cobalt text-white"
                : "border border-line bg-surface text-muted hover:text-ink"
            }`}
          >
            Đã chặn ({blockedList.length})
          </button>
        </div>

        {error && (
          <div
            className="rounded-2xl border px-4 py-3 text-xs font-medium"
            style={{
              borderColor: "var(--danger)",
              backgroundColor: "var(--danger-bg)",
              color: "var(--danger)",
            }}
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-2.5">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-18 animate-pulse rounded-2xl border border-line bg-surface"
              />
            ))}
          </div>
        ) : tab === "friends" ? (
          acceptedFriends.length === 0 ? (
            <div className="rounded-3xl border border-line bg-surface p-8 text-center">
              <p className="text-sm font-semibold text-ink">
                Chưa có bạn bè nào
              </p>
              <p className="mt-1 text-xs text-muted">
                Chuyển sang mục Gợi ý để tìm và kết bạn ngay.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {acceptedFriends.map(({ friendship, user }) =>
                user ? (
                  <div
                    key={friendship.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-3.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar
                        src={user.avatar_url}
                        name={user.username}
                        size="md"
                        online
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink">
                          {user.username}
                        </p>
                        <p className="truncate text-xs text-muted">
                          {user.email}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === user.user_id}
                        onClick={() => handleMessage(user.user_id)}
                        className="rounded-full bg-cobalt px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-cobalt-hover disabled:opacity-60"
                      >
                        Nhắn tin
                      </button>
                      <button
                        type="button"
                        disabled={busyId === friendship.id}
                        onClick={() => handleRemove(friendship.id)}
                        className="rounded-full border border-line bg-page px-3 py-1.5 text-xs font-medium text-muted transition hover:text-ink"
                      >
                        Hủy
                      </button>
                    </div>
                  </div>
                ) : null
              )}
            </div>
          )
        ) : tab === "requests" ? (
          <div className="space-y-5">
            <section className="space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
                Lời mời đã nhận ({incomingRequests.length})
              </h2>
              {incomingRequests.length === 0 ? (
                <p className="rounded-2xl border border-line bg-surface p-5 text-center text-xs text-muted">
                  Không có lời mời kết bạn nào đang chờ.
                </p>
              ) : (
                incomingRequests.map(({ friendship, user }) => (
                  <div
                    key={friendship.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-3.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar
                        src={user?.avatar_url}
                        name={user?.username || "O"}
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink">
                          {user?.username || "Người dùng Orbit"}
                        </p>
                        <p className="truncate text-xs text-muted">
                          {user?.email || ""}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === friendship.id}
                        onClick={() => handleAccept(friendship.id)}
                        className="rounded-full bg-cobalt px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-cobalt-hover disabled:opacity-60"
                      >
                        Xác nhận
                      </button>
                      <button
                        type="button"
                        disabled={busyId === friendship.id}
                        onClick={() => handleRemove(friendship.id)}
                        className="rounded-full border border-line bg-page px-3 py-1.5 text-xs font-medium text-muted hover:text-ink"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                ))
              )}
            </section>

            {outgoingRequests.length > 0 && (
              <section className="space-y-2.5">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Đã gửi ({outgoingRequests.length})
                </h2>
                {outgoingRequests.map(({ friendship, user }) => (
                  <div
                    key={friendship.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-3.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar
                        src={user?.avatar_url}
                        name={user?.username || "O"}
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink">
                          {user?.username || "Người dùng Orbit"}
                        </p>
                        <p className="text-xs text-cobalt">
                          Đang chờ xác nhận
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === friendship.id}
                      onClick={() => handleRemove(friendship.id)}
                      className="rounded-full border border-line bg-page px-3.5 py-1.5 text-xs font-medium text-muted hover:text-ink"
                    >
                      Thu hồi
                    </button>
                  </div>
                ))}
              </section>
            )}
          </div>
        ) : tab === "discover" ? (
          suggestions.length === 0 ? (
            <div className="rounded-3xl border border-line bg-surface p-8 text-center">
              <p className="text-sm font-semibold text-ink">
                Không tìm thấy gợi ý nào khác
              </p>
              <p className="mt-1 text-xs text-muted">
                Thử tìm bằng tên hoặc email chính xác của bạn bè.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {suggestions.map((u) => (
                <div
                  key={u.user_id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-3.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar src={u.avatar_url} name={u.username} size="md" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">
                        {u.username}
                      </p>
                      <p className="truncate text-xs text-muted">{u.email}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === u.user_id}
                      onClick={() => handleAddFriend(u.user_id)}
                      className="rounded-full bg-cobalt px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-cobalt-hover disabled:opacity-60"
                    >
                      Thêm bạn bè
                    </button>
                    <button
                      type="button"
                      disabled={busyId === u.user_id}
                      onClick={() => handleMessage(u.user_id)}
                      className="rounded-full border border-line bg-page px-3.5 py-1.5 text-xs font-medium text-ink transition hover:border-cobalt/40"
                    >
                      Nhắn tin
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : blockedList.length === 0 ? (
          <div className="rounded-3xl border border-line bg-surface p-8 text-center">
            <p className="text-sm font-semibold text-ink">
              Chưa chặn người dùng nào
            </p>
            <p className="mt-1 text-xs text-muted">
              Những người bạn đã chặn sẽ hiển thị ở đây để bạn quản lý hoặc bỏ
              chặn bất cứ lúc nào.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {blockedList.map(({ record, user }) => (
              <div
                key={record.blocked_id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-3.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar
                    src={user?.avatar_url}
                    name={user?.username || "O"}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink">
                      {user?.username || "Người dùng Orbit"}
                    </p>
                    <p className="truncate text-xs text-muted">
                      {user?.email || "Đã bị chặn"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyId === record.blocked_id}
                  onClick={() => handleUnblock(record.blocked_id)}
                  className="rounded-full border border-line bg-bubble-in px-4 py-1.5 text-xs font-semibold text-ink transition hover:border-cobalt/40 hover:text-cobalt disabled:opacity-60"
                >
                  Bỏ chặn
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <MyQrModal
        open={qrOpen}
        userId={userId}
        username={displayName}
        avatarUrl={profile?.avatar_url}
        onClose={() => setQrOpen(false)}
      />
    </main>
  );
}

export default function PeoplePage() {
  return (
    <Suspense fallback={<PeoplePageFallback />}>
      <PeoplePageInner />
    </Suspense>
  );
}
