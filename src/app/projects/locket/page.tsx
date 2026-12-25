"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useTheme } from "@/components/ThemeProvider";
import { listMyConversations, sendMessage, type ConversationWithMembers } from "@/lib/chat";
import {
  createLocketPost,
  deleteLocketPost,
  listLocketPosts,
  LOCKET_EMOJIS,
  toggleLocketReaction,
  type LocketEmoji,
  type LocketReactionRow,
} from "@/lib/locket";
import { uploadCompressedMedia } from "@/lib/media";
import { getDisplayName, getProfilesMap } from "@/lib/profile";
import { playClick, playSuccess } from "@/lib/sounds";
import { supabase } from "@/lib/supabase";
import type { LocketPost, UserProfile } from "@/types/database";

function formatVietnameseTime(iso: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";

  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return "Vừa xong";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} giờ trước`;

  return date.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getConversationLabel(
  conv: ConversationWithMembers,
  currentUserId: string,
  profilesMap: Record<string, UserProfile>
): string {
  if (conv.is_group) {
    return conv.name.trim() || "Nhóm chat";
  }
  const other =
    conv.members.find((m) => m.user_id !== currentUserId) ?? conv.members[0];
  if (!other) return conv.name.trim() || "Trò chuyện riêng";
  return getDisplayName(profilesMap[other.user_id], other.user_email);
}

export default function LocketPage() {
  const { userId, userEmail, profile } = useTheme();
  const displayName = useMemo(
    () => getDisplayName(profile, userEmail),
    [profile, userEmail]
  );

  // Feed & audience state
  const [posts, setPosts] = useState<LocketPost[]>([]);
  const [reactions, setReactions] = useState<LocketReactionRow[]>([]);
  const [conversations, setConversations] = useState<ConversationWithMembers[]>([]);
  const [profilesMap, setProfilesMap] = useState<Record<string, UserProfile>>({});
  const [loadingFeed, setLoadingFeed] = useState(true);

  // Composer state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [caption, setCaption] = useState("");
  const [selectedConvId, setSelectedConvId] = useState("");
  const [posting, setPosting] = useState(false);

  // Per-card interaction state
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [sendingReplyId, setSendingReplyId] = useState<string | null>(null);
  const [sentReplyIds, setSentReplyIds] = useState<Record<string, boolean>>({});

  // Feedback message
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const libraryInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrlRef = useRef<string>("");
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showFeedback = useCallback((type: "success" | "error", text: string) => {
    setFeedback({ type, text });
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => {
      setFeedback(null);
    }, 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  // Load initial 30 posts + user's conversations + Realtime INSERT subscription
  useEffect(() => {
    if (!userId) return;
    let active = true;

    Promise.all([listLocketPosts(30), listMyConversations(userId)])
      .then(async ([feedRes, convs]) => {
        if (!active) return;
        setPosts(feedRes.posts);
        setReactions(feedRes.reactions);
        setConversations(convs);

        const memberIds = convs.flatMap((c) => c.members.map((m) => m.user_id));
        if (memberIds.length > 0) {
          const pMap = await getProfilesMap(memberIds);
          if (active) setProfilesMap(pMap);
        }
      })
      .catch((err) => {
        if (!active) return;
        showFeedback(
          "error",
          err instanceof Error ? err.message : "Không thể tải bảng tin Locket."
        );
      })
      .finally(() => {
        if (active) setLoadingFeed(false);
      });

    const channel = supabase
      .channel("locket-feed-realtime")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "locket_posts",
        },
        (payload) => {
          if (!active) return;
          const incoming = payload.new as LocketPost;
          setPosts((prev) => {
            if (prev.some((p) => p.id === incoming.id)) return prev;
            return [incoming, ...prev].slice(0, 30);
          });
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [showFeedback, userId]);

  const conversationNamesMap = useMemo(() => {
    const map: Record<string, string> = {};
    if (!userId) return map;
    for (const c of conversations) {
      map[c.id] = getConversationLabel(c, userId, profilesMap);
    }
    return map;
  }, [conversations, profilesMap, userId]);

  const clearSelectedPhoto = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = "";
    }
    setSelectedFile(null);
    setPreviewUrl("");
    if (cameraInputRef.current) cameraInputRef.current.value = "";
    if (libraryInputRef.current) libraryInputRef.current.value = "";
  }, []);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showFeedback("error", "Vui lòng chọn tệp hình ảnh hợp lệ.");
      return;
    }
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    const objectUrl = URL.createObjectURL(file);
    previewUrlRef.current = objectUrl;
    setSelectedFile(file);
    setPreviewUrl(objectUrl);
    playClick();
  };

  const handlePublish = async (e: FormEvent) => {
    e.preventDefault();
    if (!userId || !selectedFile || posting) return;

    setPosting(true);
    try {
      const imageUrl = await uploadCompressedMedia(userId, selectedFile, "locket");
      const created = await createLocketPost({
        authorId: userId,
        authorName: displayName,
        imageUrl,
        caption,
        conversationId: selectedConvId || null,
      });

      setPosts((prev) => {
        if (prev.some((p) => p.id === created.id)) return prev;
        return [created, ...prev].slice(0, 30);
      });

      playSuccess();
      clearSelectedPhoto();
      setCaption("");
      showFeedback("success", "Đã đăng khoảnh khắc lên Locket!");
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Không thể đăng khoảnh khắc."
      );
    } finally {
      setPosting(false);
    }
  };

  const handleDeletePost = async (postId: string) => {
    if (deletingId) return;
    playClick();
    setDeletingId(postId);
    try {
      await deleteLocketPost(postId);
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      setReactions((prev) => prev.filter((r) => r.post_id !== postId));
      showFeedback("success", "Đã xoá khoảnh khắc.");
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Không thể xoá khoảnh khắc."
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleToggleReaction = async (postId: string, emoji: LocketEmoji) => {
    if (!userId) return;
    playClick();

    const currentlyMine = reactions.some(
      (r) => r.post_id === postId && r.user_id === userId && r.emoji === emoji
    );

    // Optimistic update
    setReactions((prev) => {
      if (currentlyMine) {
        return prev.filter(
          (r) => !(r.post_id === postId && r.user_id === userId && r.emoji === emoji)
        );
      }
      return [...prev, { post_id: postId, user_id: userId, emoji }];
    });

    try {
      await toggleLocketReaction(postId, userId, emoji, currentlyMine);
    } catch (err) {
      // Revert optimistic update on failure
      setReactions((prev) => {
        if (currentlyMine) {
          return [...prev, { post_id: postId, user_id: userId, emoji }];
        }
        return prev.filter(
          (r) => !(r.post_id === postId && r.user_id === userId && r.emoji === emoji)
        );
      });
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Không thể thả cảm xúc."
      );
    }
  };

  const handleSendReply = async (e: FormEvent, post: LocketPost) => {
    e.preventDefault();
    if (!userId || !post.conversation_id) return;
    const replyText = (replyDrafts[post.id] ?? "").trim();
    if (!replyText || sendingReplyId === post.id) return;

    setSendingReplyId(post.id);
    try {
      await sendMessage({
        conversationId: post.conversation_id,
        senderId: userId,
        senderName: displayName,
        content: `📸 [Locket] ${replyText}`,
      });
      playSuccess();
      setReplyDrafts((prev) => ({ ...prev, [post.id]: "" }));
      setSentReplyIds((prev) => ({ ...prev, [post.id]: true }));
      showFeedback("success", "Đã gửi trả lời vào khung chat!");
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Không thể gửi trả lời."
      );
    } finally {
      setSendingReplyId(null);
    }
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            📸 Locket Khoảnh Khắc
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Chụp nhanh khoảnh khắc học tập &amp; cuộc sống gửi thẳng tới bạn bè.
          </p>
        </div>
        {feedback && (
          <div
            role="status"
            className={`rounded-2xl border px-4 py-2 text-sm font-medium shadow-sm ${
              feedback.type === "success"
                ? "border-emerald-200 bg-emerald-50/90 text-emerald-800"
                : "border-rose-200 bg-rose-50/90 text-rose-800"
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      {/* Top Composer Card: Đăng khoảnh khắc mới */}
      <section className="glass-surface mb-8 rounded-3xl p-5 sm:p-6">
        <h2 className="mb-4 text-lg font-bold text-slate-900">
          ✨ Đăng khoảnh khắc mới
        </h2>

        <form
          onSubmit={(e) => void handlePublish(e)}
          className="grid grid-cols-1 gap-6 md:grid-cols-[260px_1fr]"
        >
          {/* Left: Square Live Preview */}
          <div className="flex flex-col items-center gap-3">
            <div className="relative aspect-square w-full max-w-[260px] overflow-hidden rounded-3xl border border-white/60 bg-slate-900/10 shadow-inner">
              {previewUrl ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt="Xem trước khoảnh khắc"
                    className="h-full w-full object-cover"
                  />
                  {caption.trim() && (
                    <div className="pointer-events-none absolute inset-x-3 bottom-3 flex justify-center">
                      <span className="max-w-full truncate rounded-full bg-black/60 px-3.5 py-1.5 text-xs font-medium text-white backdrop-blur-md">
                        {caption.trim()}
                      </span>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={clearSelectedPhoto}
                    className="absolute right-2.5 top-2.5 rounded-full bg-black/55 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-md hover:bg-black/75"
                    aria-label="Xoá ảnh đã chọn"
                  >
                    ✕
                  </button>
                </>
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center text-slate-500">
                  <span className="text-4xl">📷</span>
                  <span className="text-xs font-medium">
                    Chụp ảnh hoặc chọn từ thư viện để xem trước tại đây
                  </span>
                </div>
              )}
            </div>

            <div className="flex w-full max-w-[260px] gap-2">
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileChange}
                className="hidden"
              />
              <input
                ref={libraryInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="flex-1 rounded-2xl border border-indigo-200 bg-white/80 px-3 py-2 text-xs font-semibold text-slate-800 shadow-sm hover:bg-white"
              >
                📷 Chụp ảnh
              </button>
              <button
                type="button"
                onClick={() => libraryInputRef.current?.click()}
                className="flex-1 rounded-2xl border border-indigo-200 bg-white/80 px-3 py-2 text-xs font-semibold text-slate-800 shadow-sm hover:bg-white"
              >
                🖼️ Chọn từ thư viện
              </button>
            </div>
          </div>

          {/* Right: Caption, Audience & Submit */}
          <div className="flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="locket-caption"
                    className="text-xs font-semibold uppercase tracking-wide text-slate-600"
                  >
                    Chú thích khoảnh khắc
                  </label>
                  <span className="text-xs text-slate-500">
                    {caption.length}/140
                  </span>
                </div>
                <input
                  id="locket-caption"
                  type="text"
                  maxLength={140}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Viết 1 dòng ngắn cho khoảnh khắc này..."
                  className="w-full rounded-2xl border border-slate-200 bg-white/85 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="locket-audience"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
                >
                  Chia sẻ tới
                </label>
                <select
                  id="locket-audience"
                  value={selectedConvId}
                  onChange={(e) => setSelectedConvId(e.target.value)}
                  className="w-full rounded-2xl border border-slate-200 bg-white/85 px-4 py-3 text-sm text-slate-900 focus:border-indigo-400 focus:outline-none"
                >
                  <option value="">Tất cả bạn bè</option>
                  {conversations.map((conv) => (
                    <option key={conv.id} value={conv.id}>
                      {conv.is_group ? "👥 " : "💬 "}
                      {userId
                        ? getConversationLabel(conv, userId, profilesMap)
                        : conv.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center justify-end pt-2">
              <button
                type="submit"
                disabled={!selectedFile || posting || !userId}
                className="w-full rounded-2xl bg-gradient-to-r from-indigo-600 to-fuchsia-600 px-6 py-3 text-sm font-bold text-white shadow-md transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                {posting ? "Đang nén & đăng ảnh..." : "✨ Đăng lên Locket"}
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Lưới Khoảnh Khắc (Locket Feed) */}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">
            🖼️ Lưới Khoảnh Khắc
          </h2>
          <span className="text-xs font-medium text-slate-500">
            {posts.length} khoảnh khắc gần nhất
          </span>
        </div>

        {loadingFeed ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="glass-surface animate-pulse rounded-3xl p-4"
              >
                <div className="aspect-square w-full rounded-2xl bg-slate-200/70" />
                <div className="mt-3 h-4 w-1/2 rounded bg-slate-200/70" />
                <div className="mt-2 h-8 w-full rounded-xl bg-slate-200/50" />
              </div>
            ))}
          </div>
        ) : posts.length === 0 ? (
          <div className="glass-surface rounded-3xl p-10 text-center">
            <p className="text-3xl">🌟</p>
            <p className="mt-2 text-base font-semibold text-slate-800">
              Chưa có khoảnh khắc nào
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Hãy chụp một bức ảnh đầu tiên ở khung phía trên nhé!
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((post) => {
              const postReactions = reactions.filter((r) => r.post_id === post.id);
              const isMine = post.author_id === userId;
              const convLabel = post.conversation_id
                ? conversationNamesMap[post.conversation_id] ?? "Nhóm chat"
                : null;

              return (
                <article
                  key={post.id}
                  className="glass-surface flex flex-col justify-between rounded-3xl p-3.5 sm:p-4"
                >
                  <div>
                    {/* Square Photo + Classic Locket Caption Overlay */}
                    <div className="relative overflow-hidden rounded-2xl bg-slate-900/10">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={post.image_url}
                        alt={post.caption || `Khoảnh khắc của ${post.author_name}`}
                        loading="lazy"
                        className="aspect-square w-full rounded-2xl object-cover"
                      />
                      {post.caption.trim() && (
                        <div className="pointer-events-none absolute inset-x-3 bottom-3 flex justify-center">
                          <p className="max-w-full rounded-full bg-black/60 px-3.5 py-1.5 text-center text-xs font-medium text-white shadow-sm backdrop-blur-md sm:text-sm">
                            {post.caption}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Author + Time + Delete */}
                    <div className="mt-3 flex items-start justify-between gap-2 px-1">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-slate-900">
                            {post.author_name}
                          </span>
                          {convLabel && (
                            <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                              🔒 {convLabel}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          {formatVietnameseTime(post.created_at)}
                        </p>
                      </div>

                      {isMine && (
                        <button
                          type="button"
                          onClick={() => void handleDeletePost(post.id)}
                          disabled={deletingId === post.id}
                          className="shrink-0 rounded-xl px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-500/10 disabled:opacity-50"
                          title="Xoá khoảnh khắc"
                        >
                          {deletingId === post.id ? "Đang xoá..." : "🗑️ Xoá"}
                        </button>
                      )}
                    </div>

                    {/* 4 Emoji Reaction Buttons */}
                    <div className="mt-3 flex flex-wrap gap-1.5 px-0.5">
                      {LOCKET_EMOJIS.map((emoji) => {
                        const count = postReactions.filter(
                          (r) => r.emoji === emoji
                        ).length;
                        const active = Boolean(
                          userId &&
                            postReactions.some(
                              (r) => r.user_id === userId && r.emoji === emoji
                            )
                        );
                        return (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => void handleToggleReaction(post.id, emoji)}
                            className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                              active
                                ? "border-indigo-400 bg-indigo-500/20 text-indigo-700 shadow-sm"
                                : "border-slate-200/80 bg-white/60 text-slate-700 hover:bg-white"
                            }`}
                          >
                            <span>{emoji}</span>
                            {count > 0 && <span>{count}</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Inline Chat Reply Box when conversation_id is set */}
                  {post.conversation_id && (
                    <form
                      onSubmit={(e) => void handleSendReply(e, post)}
                      className="mt-3 flex items-center gap-1.5 border-t border-slate-200/60 pt-3"
                    >
                      <input
                        type="text"
                        value={replyDrafts[post.id] ?? ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          setReplyDrafts((prev) => ({
                            ...prev,
                            [post.id]: val,
                          }));
                          if (sentReplyIds[post.id]) {
                            setSentReplyIds((prev) => ({
                              ...prev,
                              [post.id]: false,
                            }));
                          }
                        }}
                        placeholder={
                          sentReplyIds[post.id]
                            ? "Đã gửi! Nhập thêm để trả lời..."
                            : "Trả lời vào khung chat..."
                        }
                        className="min-w-0 flex-1 rounded-xl border border-slate-200/80 bg-white/75 px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={
                          !(replyDrafts[post.id] ?? "").trim() ||
                          sendingReplyId === post.id
                        }
                        className="shrink-0 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {sendingReplyId === post.id ? "..." : "Gửi"}
                      </button>
                    </form>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
