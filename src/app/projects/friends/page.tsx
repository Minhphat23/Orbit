"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "@/components/ThemeProvider";
import {
  acceptFriendRequest,
  discoverUsers,
  listMyFriendships,
  removeFriendship,
  sendFriendRequest,
  startDirectChatById,
} from "@/lib/friends";
import { playClick, playSuccess } from "@/lib/sounds";
import { isSupabaseConfigured } from "@/lib/supabase";
import type { DiscoverableUser, Friendship } from "@/types/database";

type PeopleTab = "friends" | "requests" | "suggestions";

function getUserDisplayName(user: Pick<DiscoverableUser, "username" | "email">): string {
  const name = user.username?.trim();
  if (name) return name;
  const emailPrefix = user.email?.split("@")[0]?.trim();
  return emailPrefix || "Người dùng";
}

function matchesSearch(user: DiscoverableUser, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;
  const name = (user.username || "").toLowerCase();
  const email = (user.email || "").toLowerCase();
  return name.includes(normalizedQuery) || email.includes(normalizedQuery);
}

function PersonAvatar({ user }: { user: DiscoverableUser }) {
  const displayName = getUserDisplayName(user);
  const initial = displayName.charAt(0).toUpperCase() || "U";

  return (
    <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full bg-gradient-to-br from-indigo-500 via-sky-500 to-fuchsia-500 text-white shadow-sm">
      {user.avatar_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={user.avatar_url}
          alt={displayName}
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center text-base font-bold">
          {initial}
        </span>
      )}
    </div>
  );
}

export default function FriendsPage() {
  const router = useRouter();
  const { userId } = useTheme();

  const [activeTab, setActiveTab] = useState<PeopleTab>("friends");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");

  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [directoryUsers, setDirectoryUsers] = useState<DiscoverableUser[]>([]);
  const [remoteSearchUsers, setRemoteSearchUsers] = useState<DiscoverableUser[]>([]);

  const [reloadTick, setReloadTick] = useState(0);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [searchedQuery, setSearchedQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});
  const [chatStartingId, setChatStartingId] = useState<string | null>(null);

  const targetLoadKey = userId ? `${userId}:${reloadTick}` : null;
  const loading = Boolean(
    userId && isSupabaseConfigured && loadedKey !== targetLoadKey
  );
  const searchingSuggestions = Boolean(
    userId &&
      isSupabaseConfigured &&
      debouncedQuery &&
      searchedQuery !== debouncedQuery
  );

  // Debounce search query asynchronously (avoids synchronous setState in effects)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  // Initial load & manual refresh
  useEffect(() => {
    if (!userId || !isSupabaseConfigured) return;

    let active = true;
    const currentKey = `${userId}:${reloadTick}`;

    Promise.all([discoverUsers(""), listMyFriendships(userId)])
      .then(([users, rows]) => {
        if (!active) return;
        setDirectoryUsers(users);
        setFriendships(rows);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Không thể tải danh sách mọi người."
        );
      })
      .finally(() => {
        if (active) setLoadedKey(currentKey);
      });

    return () => {
      active = false;
    };
  }, [userId, reloadTick]);

  // Remote search when user types a query
  useEffect(() => {
    if (!userId || !isSupabaseConfigured || !debouncedQuery) return;

    let active = true;
    const currentQuery = debouncedQuery;

    discoverUsers(currentQuery)
      .then((users) => {
        if (!active) return;
        setRemoteSearchUsers(users);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Không thể tìm kiếm người dùng."
        );
      })
      .finally(() => {
        if (active) setSearchedQuery(currentQuery);
      });

    return () => {
      active = false;
    };
  }, [userId, debouncedQuery]);

  const usersById = useMemo(() => {
    const map: Record<string, DiscoverableUser> = {};
    for (const user of directoryUsers) {
      map[user.user_id] = user;
    }
    for (const user of remoteSearchUsers) {
      map[user.user_id] = user;
    }
    return map;
  }, [directoryUsers, remoteSearchUsers]);

  const normalizedQuery = query.trim().toLowerCase();

  const resolveOtherUser = useMemo(() => {
    return (otherUserId: string): DiscoverableUser => {
      return (
        usersById[otherUserId] ?? {
          user_id: otherUserId,
          email: "",
          username: "Người dùng",
          avatar_url: "",
        }
      );
    };
  }, [usersById]);

  const acceptedFriends = useMemo(() => {
    if (!userId) return [];
    return friendships
      .filter((f) => f.status === "accepted")
      .map((friendship) => {
        const otherId =
          friendship.requester_id === userId
            ? friendship.addressee_id
            : friendship.requester_id;
        return {
          friendship,
          user: resolveOtherUser(otherId),
        };
      });
  }, [friendships, resolveOtherUser, userId]);

  const incomingRequests = useMemo(() => {
    if (!userId) return [];
    return friendships
      .filter((f) => f.status === "pending" && f.addressee_id === userId)
      .map((friendship) => ({
        friendship,
        user: resolveOtherUser(friendship.requester_id),
      }));
  }, [friendships, resolveOtherUser, userId]);

  const outgoingRequests = useMemo(() => {
    if (!userId) return [];
    return friendships
      .filter((f) => f.status === "pending" && f.requester_id === userId)
      .map((friendship) => ({
        friendship,
        user: resolveOtherUser(friendship.addressee_id),
      }));
  }, [friendships, resolveOtherUser, userId]);

  const connectedUserIds = useMemo(() => {
    const ids = new Set<string>();
    if (userId) ids.add(userId);
    for (const f of friendships) {
      ids.add(f.requester_id);
      ids.add(f.addressee_id);
    }
    return ids;
  }, [friendships, userId]);

  const filteredFriends = useMemo(() => {
    return acceptedFriends.filter(({ user }) =>
      matchesSearch(user, normalizedQuery)
    );
  }, [acceptedFriends, normalizedQuery]);

  const filteredIncoming = useMemo(() => {
    return incomingRequests.filter(({ user }) =>
      matchesSearch(user, normalizedQuery)
    );
  }, [incomingRequests, normalizedQuery]);

  const filteredOutgoing = useMemo(() => {
    return outgoingRequests.filter(({ user }) =>
      matchesSearch(user, normalizedQuery)
    );
  }, [outgoingRequests, normalizedQuery]);

  const suggestedUsers = useMemo(() => {
    const source = debouncedQuery ? remoteSearchUsers : directoryUsers;
    return source.filter((u) => {
      if (connectedUserIds.has(u.user_id)) return false;
      return matchesSearch(u, normalizedQuery);
    });
  }, [
    connectedUserIds,
    debouncedQuery,
    directoryUsers,
    normalizedQuery,
    remoteSearchUsers,
  ]);

  function setItemBusy(key: string, value: boolean) {
    setBusyIds((prev) => {
      if (value) return { ...prev, [key]: true };
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  async function refreshFriendships() {
    if (!userId) return;
    const latest = await listMyFriendships(userId);
    setFriendships(latest);
  }

  async function handleStartChat(targetUserId: string) {
    if (!userId || chatStartingId) return;
    playClick();
    setChatStartingId(targetUserId);
    setError(null);
    try {
      await startDirectChatById(targetUserId);
      router.push("/projects/chat");
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể mở cuộc trò chuyện lúc này."
      );
      setChatStartingId(null);
    }
  }

  async function handleSendRequest(targetUserId: string) {
    if (!userId || busyIds[targetUserId]) return;
    playClick();
    setItemBusy(targetUserId, true);
    setError(null);
    try {
      await sendFriendRequest(userId, targetUserId);
      await refreshFriendships();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Không thể gửi lời mời kết bạn."
      );
    } finally {
      setItemBusy(targetUserId, false);
    }
  }

  async function handleAcceptRequest(friendshipId: string) {
    if (!userId || busyIds[friendshipId]) return;
    setItemBusy(friendshipId, true);
    setError(null);
    try {
      await acceptFriendRequest(friendshipId);
      playSuccess();
      await refreshFriendships();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Không thể xác nhận lời mời."
      );
    } finally {
      setItemBusy(friendshipId, false);
    }
  }

  async function handleRemoveFriendship(friendshipId: string) {
    if (!userId || busyIds[friendshipId]) return;
    playClick();
    setItemBusy(friendshipId, true);
    setError(null);
    try {
      await removeFriendship(friendshipId);
      await refreshFriendships();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Không thể cập nhật kết bạn."
      );
    } finally {
      setItemBusy(friendshipId, false);
    }
  }

  function handleTabChange(nextTab: PeopleTab) {
    playClick();
    setActiveTab(nextTab);
  }

  return (
    <main className="mx-auto w-full max-w-2xl overflow-x-hidden px-3 py-4 sm:px-6 sm:py-6">
      {/* Header */}
      <header className="glass-surface mb-4 rounded-3xl p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-extrabold tracking-tight text-gray-900 sm:text-3xl">
              Mọi người
            </h1>
            <p className="mt-0.5 text-xs text-gray-500 sm:text-sm">
              Kết nối bạn bè, nhận lời mời và nhắn tin tức thì
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              playClick();
              setReloadTick((n) => n + 1);
            }}
            disabled={loading}
            title="Làm mới"
            aria-label="Làm mới danh sách"
            className="shrink-0 rounded-full border border-gray-200/80 bg-white/70 px-3 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-white disabled:opacity-50"
          >
            ↻ Làm mới
          </button>
        </div>

        {/* Search bar */}
        <div className="relative mt-3.5">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="🔍 Tìm bạn theo tên hoặc email..."
            aria-label="Tìm bạn theo tên hoặc email"
            className="w-full rounded-full border border-gray-200/90 bg-white/80 px-4 py-2.5 pr-10 text-sm text-gray-900 placeholder-gray-400 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Xóa tìm kiếm"
              className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full px-1.5 py-0.5 text-xs font-bold text-gray-400 hover:bg-gray-200/60 hover:text-gray-700"
            >
              ✕
            </button>
          )}
        </div>

        {/* 3 Messenger-inspired pill tabs */}
        <div
          role="tablist"
          aria-label="Danh mục mọi người"
          className="mt-3.5 flex flex-wrap items-center gap-1.5 sm:gap-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "friends"}
            onClick={() => handleTabChange("friends")}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition sm:px-4 sm:py-2 sm:text-sm ${
              activeTab === "friends"
                ? "bg-indigo-600 text-white shadow-sm"
                : "bg-white/60 text-gray-700 hover:bg-white/90"
            }`}
          >
            Bạn bè ({acceptedFriends.length})
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "requests"}
            onClick={() => handleTabChange("requests")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition sm:px-4 sm:py-2 sm:text-sm ${
              activeTab === "requests"
                ? "bg-indigo-600 text-white shadow-sm"
                : "bg-white/60 text-gray-700 hover:bg-white/90"
            }`}
          >
            <span>Lời mời ({incomingRequests.length})</span>
            {incomingRequests.length > 0 && activeTab !== "requests" && (
              <span className="h-2 w-2 rounded-full bg-rose-500" />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "suggestions"}
            onClick={() => handleTabChange("suggestions")}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition sm:px-4 sm:py-2 sm:text-sm ${
              activeTab === "suggestions"
                ? "bg-indigo-600 text-white shadow-sm"
                : "bg-white/60 text-gray-700 hover:bg-white/90"
            }`}
          >
            Gợi ý kết bạn
          </button>
        </div>
      </header>

      {/* Error banner */}
      {error && (
        <div
          role="alert"
          className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-rose-300/80 bg-rose-50/90 px-4 py-3 text-xs font-medium text-rose-700 sm:text-sm"
        >
          <span className="min-w-0 flex-1 break-words">{error}</span>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setReloadTick((n) => n + 1);
            }}
            className="shrink-0 rounded-full bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700"
          >
            Thử lại
          </button>
        </div>
      )}

      {/* Loading skeleton */}
      {loading ? (
        <div className="space-y-2.5" aria-busy="true" aria-label="Đang tải">
          {[0, 1, 2, 3].map((item) => (
            <div
              key={item}
              className="glass-surface flex items-center gap-3 rounded-2xl p-3.5 animate-pulse"
            >
              <div className="h-12 w-12 shrink-0 rounded-full bg-gray-300/50" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-3.5 w-32 rounded-full bg-gray-300/60" />
                <div className="h-3 w-44 max-w-full rounded-full bg-gray-300/40" />
              </div>
              <div className="h-8 w-20 shrink-0 rounded-full bg-gray-300/50" />
            </div>
          ))}
        </div>
      ) : null}

      {/* Tab 1: Bạn bè */}
      {!loading && activeTab === "friends" && (
        <section aria-label="Danh sách bạn bè" className="space-y-2.5">
          {filteredFriends.length === 0 ? (
            <div className="glass-surface rounded-3xl p-8 text-center">
              <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-indigo-500/15 text-2xl">
                👋
              </div>
              <h2 className="text-base font-bold text-gray-900">
                {normalizedQuery
                  ? "Không tìm thấy bạn bè phù hợp"
                  : "Bạn chưa có bạn bè nào"}
              </h2>
              <p className="mt-1 text-xs text-gray-500 sm:text-sm">
                {normalizedQuery
                  ? "Thử tìm bằng tên khác hoặc email khác nhé."
                  : "Chuyển sang mục Gợi ý kết bạn để tìm và thêm bạn mới."}
              </p>
              {!normalizedQuery && (
                <button
                  type="button"
                  onClick={() => handleTabChange("suggestions")}
                  className="mt-4 rounded-full bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 sm:text-sm"
                >
                  Khám phá gợi ý kết bạn
                </button>
              )}
            </div>
          ) : (
            filteredFriends.map(({ friendship, user }) => {
              const isBusy = Boolean(busyIds[friendship.id]);
              const isStartingChat = chatStartingId === user.user_id;
              return (
                <article
                  key={friendship.id}
                  className="glass-surface flex flex-col gap-3 rounded-2xl p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <PersonAvatar user={user} />
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-sm font-bold text-gray-900 sm:text-base">
                        {getUserDisplayName(user)}
                      </h3>
                      {user.email && (
                        <p className="truncate text-xs text-gray-500">
                          {user.email}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2 pl-15 sm:pl-0">
                    <button
                      type="button"
                      disabled={isBusy || isStartingChat}
                      onClick={() => void handleStartChat(user.user_id)}
                      className="flex-1 rounded-full bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60 sm:flex-none"
                    >
                      {isStartingChat ? "Đang mở..." : "💬 Nhắn tin"}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || isStartingChat}
                      onClick={() => void handleRemoveFriendship(friendship.id)}
                      className="rounded-full border border-gray-200/80 bg-white/70 px-3.5 py-2 text-xs font-semibold text-gray-700 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-60"
                    >
                      {isBusy ? "Đang xử lý..." : "Hủy kết bạn"}
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </section>
      )}

      {/* Tab 2: Lời mời */}
      {!loading && activeTab === "requests" && (
        <section aria-label="Lời mời kết bạn" className="space-y-4">
          {/* Incoming */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-bold tracking-wide text-gray-500 uppercase">
                Lời mời đã nhận ({filteredIncoming.length})
              </h2>
            </div>

            {filteredIncoming.length === 0 ? (
              <div className="glass-surface rounded-2xl p-5 text-center text-xs text-gray-500 sm:text-sm">
                {normalizedQuery
                  ? "Không có lời mời nào khớp với từ khóa."
                  : "Chưa có lời mời kết bạn nào gửi đến bạn."}
              </div>
            ) : (
              filteredIncoming.map(({ friendship, user }) => {
                const isBusy = Boolean(busyIds[friendship.id]);
                return (
                  <article
                    key={friendship.id}
                    className="glass-surface flex flex-col gap-3 rounded-2xl p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <PersonAvatar user={user} />
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-sm font-bold text-gray-900 sm:text-base">
                          {getUserDisplayName(user)}
                        </h3>
                        {user.email && (
                          <p className="truncate text-xs text-gray-500">
                            {user.email}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2 pl-15 sm:pl-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleAcceptRequest(friendship.id)}
                        className="flex-1 rounded-full bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60 sm:flex-none"
                      >
                        {isBusy ? "Đang xử lý..." : "Xác nhận"}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleRemoveFriendship(friendship.id)
                        }
                        aria-label="Từ chối lời mời"
                        title="Từ chối lời mời"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gray-200/80 bg-white/70 text-xs font-bold text-gray-600 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-60"
                      >
                        ✕
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>

          {/* Outgoing */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-bold tracking-wide text-gray-500 uppercase">
                Đã gửi lời mời ({filteredOutgoing.length})
              </h2>
            </div>

            {filteredOutgoing.length === 0 ? (
              <div className="glass-surface rounded-2xl p-5 text-center text-xs text-gray-500 sm:text-sm">
                {normalizedQuery
                  ? "Không có lời mời đã gửi nào khớp với từ khóa."
                  : "Bạn chưa gửi lời mời kết bạn nào đang chờ phản hồi."}
              </div>
            ) : (
              filteredOutgoing.map(({ friendship, user }) => {
                const isBusy = Boolean(busyIds[friendship.id]);
                return (
                  <article
                    key={friendship.id}
                    className="glass-surface flex flex-col gap-3 rounded-2xl p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <PersonAvatar user={user} />
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-sm font-bold text-gray-900 sm:text-base">
                          {getUserDisplayName(user)}
                        </h3>
                        {user.email && (
                          <p className="truncate text-xs text-gray-500">
                            {user.email}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2 pl-15 sm:pl-0">
                      <span className="rounded-full bg-indigo-500/12 px-3 py-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-300">
                        Đã gửi lời mời
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleRemoveFriendship(friendship.id)
                        }
                        className="rounded-full border border-gray-200/80 bg-white/70 px-3.5 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-60"
                      >
                        {isBusy ? "Đang hủy..." : "Hủy"}
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* Tab 3: Gợi ý kết bạn */}
      {!loading && activeTab === "suggestions" && (
        <section aria-label="Gợi ý kết bạn" className="space-y-2.5">
          {searchingSuggestions ? (
            <div className="glass-surface rounded-2xl p-4 text-center text-xs font-medium text-gray-500">
              Đang tìm kiếm người dùng...
            </div>
          ) : null}

          {!searchingSuggestions && suggestedUsers.length === 0 ? (
            <div className="glass-surface rounded-3xl p-8 text-center">
              <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-sky-500/15 text-2xl">
                ✨
              </div>
              <h2 className="text-base font-bold text-gray-900">
                {normalizedQuery
                  ? "Không tìm thấy người dùng phù hợp"
                  : "Chưa có gợi ý kết bạn mới"}
              </h2>
              <p className="mt-1 text-xs text-gray-500 sm:text-sm">
                {normalizedQuery
                  ? "Kiểm tra lại tên hoặc email bạn vừa nhập nhé."
                  : "Bạn đã kết nối với tất cả mọi người hiện có."}
              </p>
            </div>
          ) : (
            suggestedUsers.map((user) => {
              const isBusy = Boolean(busyIds[user.user_id]);
              return (
                <article
                  key={user.user_id}
                  className="glass-surface flex flex-col gap-3 rounded-2xl p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <PersonAvatar user={user} />
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-sm font-bold text-gray-900 sm:text-base">
                        {getUserDisplayName(user)}
                      </h3>
                      {user.email && (
                        <p className="truncate text-xs text-gray-500">
                          {user.email}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center pl-15 sm:pl-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleSendRequest(user.user_id)}
                      className="w-full rounded-full bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60 sm:w-auto"
                    >
                      {isBusy ? "Đang gửi..." : "Thêm bạn bè"}
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </section>
      )}
    </main>
  );
}
