"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Avatar } from "@/components/Avatar";
import { useOrbit } from "@/components/ThemeProvider";
import {
  acceptFriendRequest,
  discoverUsers,
  listMyFriendships,
  removeFriendship,
  sendFriendRequest,
  startDirectChatById,
} from "@/lib/friends";
import { playClickSound, playSendSound } from "@/lib/sounds";
import type { DiscoverableUser, Friendship } from "@/types/orbit";

type PeopleTab = "friends" | "requests" | "discover";

export default function PeoplePage() {
  const router = useRouter();
  const { userId } = useOrbit();

  const [tab, setTab] = useState<PeopleTab>("friends");
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<DiscoverableUser[]>([]);
  const [directory, setDirectory] = useState<DiscoverableUser[]>([]);
  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(
    async (searchText: string) => {
      if (!userId) return;
      try {
        const [fList, uList, allList] = await Promise.all([
          listMyFriendships(userId),
          discoverUsers(searchText),
          searchText.trim() ? discoverUsers("") : Promise.resolve(null),
        ]);
        setFriendships(fList);
        setUsers(uList);
        setDirectory(allList ?? uList);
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
    return users.filter((u) => !connected.has(u.user_id));
  }, [users, friendships, userId]);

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

  if (!userId) return null;

  return (
    <main className="h-full w-full overflow-y-auto bg-page px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-2xl space-y-5">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              Mọi người
            </h1>
            <p className="text-xs text-muted">
              Kết bạn trực tiếp và bắt đầu trò chuyện trên Orbit.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadData(query)}
            className="rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-medium text-muted transition hover:text-cobalt"
          >
            Làm mới
          </button>
        </header>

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
                        <p className="text-xs text-stone-blue">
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
        ) : suggestions.length === 0 ? (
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
        )}
      </div>
    </main>
  );
}
