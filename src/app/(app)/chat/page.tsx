"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useSearchParams } from "next/navigation";
import { Avatar } from "@/components/Avatar";
import { ChatInfoPanel } from "@/components/ChatInfoPanel";
import { OrbitAiModal } from "@/components/OrbitAiModal";
import { useOrbit } from "@/components/ThemeProvider";
import {
  QUICK_REACTIONS,
  createGroupChat,
  fetchMessages,
  getChatBackgroundStyle,
  getConversationAvatar,
  getConversationTitle,
  listMyConversations,
  sendMessage,
  startDirectChat,
  toggleReaction,
} from "@/lib/chat";
import { discoverUsers, listMyFriendships } from "@/lib/friends";
import { uploadOrbitImage, uploadVoiceNote } from "@/lib/media";
import { getDisplayName } from "@/lib/profile";
import { playClickSound, playReceiveSound, playSendSound } from "@/lib/sounds";
import { supabase } from "@/lib/supabase";
import type {
  ConversationWithDetails,
  DiscoverableUser,
  Message,
} from "@/types/orbit";

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

function formatListTime(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  const sameDay =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();
  if (sameDay) return formatShortTime(iso);
  return d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });
}

function formatRecTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function previewTextForMessage(msg: Message): string {
  if (msg.audio_url) return "🎤 Tin nhắn thoại";
  if (msg.content?.trim()) return msg.content.trim().slice(0, 90);
  if (msg.image_url) return "📷 Đã gửi một ảnh";
  return "Tin nhắn mới";
}

function ChatWorkspace() {
  const searchParams = useSearchParams();
  const initialConvParam = searchParams.get("c");
  const { userId, userEmail, profile } = useOrbit();
  const myDisplayName = getDisplayName(profile, userEmail);

  const [conversations, setConversations] = useState<ConversationWithDetails[]>(
    []
  );
  const [loadingList, setLoadingList] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(initialConvParam);
  const [search, setSearch] = useState("");

  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [hasMore, setHasMore] = useState(false);

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [disappearMins, setDisappearMins] = useState<number | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const [showInfo, setShowInfo] = useState(false);
  const [aiModal, setAiModal] = useState<{
    open: boolean;
    tab: "summary" | "ask";
  }>({ open: false, tab: "summary" });

  // New chat / group modal
  const [newChatModal, setNewChatModal] = useState(false);
  const [newChatMode, setNewChatMode] = useState<"dm" | "group">("dm");
  const [dmEmail, setDmEmail] = useState("");
  const [groupName, setGroupName] = useState("");
  const [groupEmails, setGroupEmails] = useState("");
  const [friendsForGroup, setFriendsForGroup] = useState<DiscoverableUser[]>(
    []
  );
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);
  const [modalBusy, setModalBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [selectedMsgId, setSelectedMsgId] = useState<string | null>(null);
  const [reactPickerFor, setReactPickerFor] = useState<string | null>(null);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const shouldSendVoiceRef = useRef(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId]
  );

  const memberNames = useMemo(() => {
    const map: Record<string, string> = {};
    if (activeConv) {
      for (const m of activeConv.members) {
        map[m.user_id] =
          m.username?.trim() || m.user_email?.split("@")[0] || "Thành viên";
      }
    }
    return map;
  }, [activeConv]);

  const loadConversations = useCallback(async () => {
    if (!userId) return;
    try {
      const list = await listMyConversations(userId);
      setConversations(list);
      setActiveId((prev) => {
        if (initialConvParam && list.some((c) => c.id === initialConvParam)) {
          return initialConvParam;
        }
        if (prev && list.some((c) => c.id === prev)) return prev;
        return prev;
      });
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Không thể tải danh sách chat."
      );
    } finally {
      setLoadingList(false);
    }
  }, [userId, initialConvParam]);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      void loadConversations();
    });
    return () => cancelAnimationFrame(id);
  }, [loadConversations]);

  // Load accepted friends when opening the New Chat / Group modal
  const openNewChatModal = async () => {
    playClickSound();
    setModalError(null);
    setSelectedFriendIds([]);
    setNewChatModal(true);
    if (!userId) return;
    try {
      const [friendships, users] = await Promise.all([
        listMyFriendships(userId),
        discoverUsers(""),
      ]);
      const acceptedIds = new Set<string>();
      for (const f of friendships) {
        if (f.status === "accepted") {
          acceptedIds.add(
            f.requester_id === userId ? f.addressee_id : f.requester_id
          );
        }
      }
      setFriendsForGroup(users.filter((u) => acceptedIds.has(u.user_id)));
    } catch {
      // optional friend picker
    }
  };

  // Load messages + subscribe realtime for active conversation
  useEffect(() => {
    if (!activeId || !userId) return;
    let mounted = true;

    const load = async () => {
      setLoadingMsgs(true);
      try {
        const list = await fetchMessages(activeId, { limit: 35 });
        if (!mounted) return;
        setMessages(list);
        setHasMore(list.length >= 35);
        setTimeout(
          () => bottomRef.current?.scrollIntoView({ behavior: "auto" }),
          50
        );
      } catch (err) {
        if (mounted) {
          setErrorBanner(
            err instanceof Error ? err.message : "Không thể tải tin nhắn."
          );
        }
      } finally {
        if (mounted) setLoadingMsgs(false);
      }
    };

    void load();

    const ch = supabase
      .channel(`orbit_chat_${activeId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${activeId}`,
        },
        (payload) => {
          const incoming = payload.new as Message;
          const normalized: Message = {
            ...incoming,
            content: incoming.content ?? "",
            image_url: incoming.image_url ?? "",
            audio_url: incoming.audio_url ?? "",
            sender_name: incoming.sender_name ?? "",
            reactions: [],
          };
          setMessages((prev) => {
            if (prev.some((m) => m.id === normalized.id)) return prev;
            return [...prev, normalized];
          });
          setConversations((prev) =>
            prev
              .map((c) =>
                c.id === activeId
                  ? {
                      ...c,
                      last_message_text: previewTextForMessage(normalized),
                      last_message_at: normalized.created_at,
                    }
                  : c
              )
              .sort((a, b) =>
                b.last_message_at.localeCompare(a.last_message_at)
              )
          );
          if (normalized.sender_id !== userId) {
            playReceiveSound();
          }
          setTimeout(
            () => bottomRef.current?.scrollIntoView({ behavior: "smooth" }),
            40
          );
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "message_reactions",
        },
        async () => {
          const refreshed = await fetchMessages(activeId, { limit: 35 }).catch(
            () => null
          );
          if (mounted && refreshed) setMessages(refreshed);
        }
      )
      .on("broadcast", { event: "typing" }, (payload) => {
        const sender = payload.payload as { userId?: string; name?: string };
        if (!sender?.userId || sender.userId === userId) return;
        const label = sender.name || "Ai đó";
        setTypingUsers((prev) =>
          prev.includes(label) ? prev : [...prev, label]
        );
        setTimeout(() => {
          setTypingUsers((prev) => prev.filter((n) => n !== label));
        }, 2500);
      })
      .subscribe();

    channelRef.current = ch;

    return () => {
      mounted = false;
      setTypingUsers([]);
      void supabase.removeChannel(ch);
      channelRef.current = null;
    };
  }, [activeId, userId]);

  const stopRecordingCleanup = useCallback(() => {
    if (recTimerRef.current) {
      clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    mediaRecorderRef.current = null;
    setRecording(false);
    setRecSeconds(0);
  }, []);

  useEffect(() => {
    return () => {
      shouldSendVoiceRef.current = false;
      stopRecordingCleanup();
    };
  }, [stopRecordingCleanup]);

  const appendSentMessage = (sent: Message) => {
    setMessages((prev) =>
      prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]
    );
    setConversations((prev) =>
      prev
        .map((c) =>
          c.id === sent.conversation_id
            ? {
                ...c,
                last_message_text: previewTextForMessage(sent),
                last_message_at: sent.created_at,
                streak_days: Math.max(c.streak_days ?? 0, 1),
              }
            : c
        )
        .sort((a, b) => b.last_message_at.localeCompare(a.last_message_at))
    );
    setTimeout(
      () => bottomRef.current?.scrollIntoView({ behavior: "smooth" }),
      40
    );
  };

  const handleLoadOlder = async () => {
    if (!activeId || messages.length === 0) return;
    const oldest = messages[0].created_at;
    try {
      const older = await fetchMessages(activeId, {
        limit: 35,
        before: oldest,
      });
      setMessages((prev) => [...older, ...prev]);
      setHasMore(older.length >= 35);
    } catch {
      // ignore
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId || !userId || !draft.trim() || sending) return;
    setSending(true);
    setErrorBanner(null);
    const text = draft.trim();
    setDraft("");
    const replyId = replyTo?.id ?? null;
    setReplyTo(null);

    try {
      const sent = await sendMessage({
        conversationId: activeId,
        senderId: userId,
        senderName: myDisplayName,
        content: text,
        replyToId: replyId,
        disappearMinutes: disappearMins,
      });
      playSendSound();
      appendSentMessage(sent);
    } catch (err) {
      setDraft(text);
      setErrorBanner(err instanceof Error ? err.message : "Gửi tin thất bại.");
    } finally {
      setSending(false);
    }
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !activeId || !userId) return;
    setUploadingImage(true);
    setErrorBanner(null);
    try {
      const imageUrl = await uploadOrbitImage(userId, "chat", file);
      const sent = await sendMessage({
        conversationId: activeId,
        senderId: userId,
        senderName: myDisplayName,
        imageUrl,
        replyToId: replyTo?.id ?? null,
        disappearMinutes: disappearMins,
      });
      setReplyTo(null);
      playSendSound();
      appendSentMessage(sent);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Tải ảnh thất bại.");
    } finally {
      setUploadingImage(false);
    }
  };

  const startVoiceRecording = async () => {
    if (!activeId || !userId || recording) return;
    setErrorBanner(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      shouldSendVoiceRef.current = false;

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const shouldSend = shouldSendVoiceRef.current;
        const mime = recorder.mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mime });
        stopRecordingCleanup();
        if (!shouldSend || blob.size === 0) return;

        setSending(true);
        try {
          const audioUrl = await uploadVoiceNote(userId, blob);
          const sent = await sendMessage({
            conversationId: activeId,
            senderId: userId,
            senderName: myDisplayName,
            audioUrl,
            replyToId: replyTo?.id ?? null,
            disappearMinutes: disappearMins,
          });
          setReplyTo(null);
          playSendSound();
          appendSentMessage(sent);
        } catch (err) {
          setErrorBanner(
            err instanceof Error ? err.message : "Gửi tin nhắn thoại thất bại."
          );
        } finally {
          setSending(false);
        }
      };

      recorder.start();
      setRecording(true);
      setRecSeconds(0);
      recTimerRef.current = setInterval(() => {
        setRecSeconds((prev) => {
          if (prev + 1 >= 60) {
            shouldSendVoiceRef.current = true;
            recorder.stop();
            return 60;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      setErrorBanner("Không thể truy cập micro. Hãy cấp quyền ghi âm.");
    }
  };

  const finishVoiceRecording = (send: boolean) => {
    shouldSendVoiceRef.current = send;
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    } else {
      stopRecordingCleanup();
    }
  };

  const handleTyping = (val: string) => {
    setDraft(val);
    if (channelRef.current && userId) {
      void channelRef.current.send({
        type: "broadcast",
        event: "typing",
        payload: { userId, name: myDisplayName },
      });
    }
  };

  const handleReact = async (msg: Message, emoji: string) => {
    if (!userId || !activeId) return;
    setReactPickerFor(null);
    setSelectedMsgId(null);
    try {
      await toggleReaction(msg.id, userId, emoji, msg.reactions);
      const refreshed = await fetchMessages(activeId, { limit: 35 });
      setMessages(refreshed);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Không thể thả cảm xúc."
      );
    }
  };

  const toggleFriendSelection = (uid: string) => {
    setSelectedFriendIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleCreateConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return;
    setModalBusy(true);
    setModalError(null);
    setErrorBanner(null);
    try {
      let newId: string;
      if (newChatMode === "dm") {
        newId = await startDirectChat(dmEmail);
      } else {
        const emails = groupEmails
          .split(/[,\s]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        newId = await createGroupChat({
          groupName,
          creatorId: userId,
          creatorEmail: userEmail,
          memberUserIds: selectedFriendIds,
          memberEmails: emails,
        });
      }
      setNewChatModal(false);
      setDmEmail("");
      setGroupName("");
      setGroupEmails("");
      setSelectedFriendIds([]);
      await loadConversations();
      setActiveId(newId);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Không thể tạo cuộc trò chuyện.";
      setModalError(msg);
      setErrorBanner(msg);
    } finally {
      setModalBusy(false);
    }
  };

  const filteredConversations = useMemo(() => {
    if (!userId) return [];
    const q = search.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) =>
      getConversationTitle(c, userId).toLowerCase().includes(q)
    );
  }, [conversations, search, userId]);

  if (!userId) return null;

  return (
    <div className="flex h-full w-full overflow-hidden bg-page">
      {/* Left Sidebar: Conversation List */}
      <section
        className={`flex h-full w-full shrink-0 flex-col border-r border-line bg-surface md:w-[320px] lg:w-[350px] ${
          activeId ? "hidden md:flex" : "flex"
        }`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between px-4">
          <h1 className="text-xl font-bold tracking-tight text-ink">
            Đoạn chat
          </h1>
          <button
            type="button"
            onClick={() => void openNewChatModal()}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-cobalt-tint text-cobalt transition hover:bg-cobalt hover:text-white"
            title="Cuộc trò chuyện mới"
            aria-label="Cuộc trò chuyện mới"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
        </div>

        <div className="px-4 pb-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm kiếm trên Orbit..."
            className="w-full rounded-full border border-line bg-page px-4 py-2 text-sm text-ink placeholder:text-muted outline-none transition focus:border-cobalt"
          />
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-4">
          {loadingList ? (
            <div className="space-y-2 px-2 pt-2">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-16 animate-pulse rounded-2xl bg-bubble-in"
                />
              ))}
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <p className="text-sm font-medium text-ink">
                Chưa có cuộc trò chuyện nào
              </p>
              <p className="mt-1 text-xs text-muted">
                Bấm nút + ở góc trên hoặc sang mục Mọi người để bắt đầu nhắn
                tin.
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              {filteredConversations.map((conv) => {
                const title = getConversationTitle(conv, userId);
                const avatar = getConversationAvatar(conv, userId);
                const selected = conv.id === activeId;
                const preview =
                  conv.last_message_text?.trim() || "Bắt đầu cuộc trò chuyện";

                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => {
                      setActiveId(conv.id);
                      setShowInfo(false);
                      setReplyTo(null);
                      setSelectedMsgId(null);
                      setReactPickerFor(null);
                    }}
                    className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${
                      selected ? "bg-cobalt-tint" : "hover:bg-page"
                    }`}
                  >
                    <Avatar
                      src={avatar}
                      name={title}
                      size="lg"
                      online={!conv.is_group}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`truncate text-sm font-semibold ${
                            selected ? "text-cobalt" : "text-ink"
                          }`}
                        >
                          {title}
                        </span>
                        <span className="shrink-0 text-[11px] text-muted">
                          {formatListTime(conv.last_message_at || conv.created_at)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <p className="truncate text-xs text-muted">{preview}</p>
                        {(conv.streak_days ?? 0) > 0 && (
                          <span className="shrink-0 rounded-full bg-cobalt-tint px-1.5 py-0.5 text-[10px] font-semibold text-cobalt">
                            🔥 {conv.streak_days}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Right Main Chat Pane */}
      <section
        className={`relative flex min-w-0 flex-1 flex-col bg-page ${
          activeId ? "flex" : "hidden md:flex"
        }`}
      >
        {!activeConv ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-3xl border border-line bg-surface text-cobalt">
              <svg className="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
              </svg>
            </div>
            <h2 className="mt-4 text-lg font-bold text-ink">
              Chào mừng đến với Orbit
            </h2>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted">
              Chọn một cuộc trò chuyện bên trái hoặc tạo nhóm mới để bắt đầu
              nhắn tin ngay.
            </p>
          </div>
        ) : (
          <div className="flex h-full min-w-0 flex-1 overflow-hidden">
            <div
              className="flex min-w-0 flex-1 flex-col bg-surface"
              style={getChatBackgroundStyle(activeConv.wallpaper)}
            >
              {/* Frosted Porcelain Header */}
              <header className="porcelain-glass z-10 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-line px-3 sm:px-4">
                <div className="flex min-w-0 items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveId(null)}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink transition hover:bg-bubble-in md:hidden"
                    aria-label="Quay lại danh sách"
                  >
                    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m15 18-6-6 6-6" />
                    </svg>
                  </button>

                  <Avatar
                    src={getConversationAvatar(activeConv, userId)}
                    name={getConversationTitle(activeConv, userId)}
                    size="md"
                    online={!activeConv.is_group}
                  />

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h2 className="truncate text-sm font-bold text-ink">
                        {getConversationTitle(activeConv, userId)}
                      </h2>
                      {(activeConv.streak_days ?? 0) > 0 && (
                        <span className="shrink-0 rounded-full bg-cobalt-tint px-1.5 py-0.5 text-[10px] font-semibold text-cobalt">
                          🔥 {activeConv.streak_days}d
                        </span>
                      )}
                    </div>
                    <p className="truncate text-[11px] text-muted">
                      {typingUsers.length > 0
                        ? `${typingUsers.join(", ")} đang nhập...`
                        : activeConv.is_group
                          ? `${activeConv.members.length} thành viên`
                          : "Đang hoạt động"}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAiModal({ open: true, tab: "summary" })}
                    className="rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-cobalt transition hover:bg-cobalt-tint"
                    title="Mở Orbit AI"
                  >
                    AI
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowInfo((prev) => !prev)}
                    className={`flex h-9 w-9 items-center justify-center rounded-full border transition ${
                      showInfo
                        ? "border-cobalt bg-cobalt text-white"
                        : "border-line bg-surface text-ink hover:bg-bubble-in"
                    }`}
                    title="Thông tin đoạn chat"
                    aria-label="Thông tin đoạn chat"
                  >
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="10" />
                      <path d="M12 16v-4M12 8h.01" />
                    </svg>
                  </button>
                </div>
              </header>

              {errorBanner && (
                <div
                  className="flex items-center justify-between border-b px-4 py-2 text-xs font-medium"
                  style={{
                    borderColor: "var(--danger)",
                    backgroundColor: "var(--danger-bg)",
                    color: "var(--danger)",
                  }}
                >
                  <span className="truncate">{errorBanner}</span>
                  <button
                    type="button"
                    onClick={() => setErrorBanner(null)}
                    className="ml-2 font-bold"
                  >
                    ✕
                  </button>
                </div>
              )}

              {/* Messages Stream */}
              <div className="flex-1 space-y-2.5 overflow-y-auto px-3 py-4 sm:px-5">
                {hasMore && (
                  <div className="flex justify-center pb-2">
                    <button
                      type="button"
                      onClick={handleLoadOlder}
                      className="rounded-full border border-line bg-surface px-3.5 py-1 text-xs font-medium text-muted transition hover:text-cobalt"
                    >
                      Tải tin nhắn cũ hơn
                    </button>
                  </div>
                )}

                {loadingMsgs ? (
                  <div className="py-10 text-center text-xs text-muted">
                    Đang tải tin nhắn...
                  </div>
                ) : messages.length === 0 ? (
                  <div className="py-16 text-center">
                    <p className="text-sm font-semibold text-ink">
                      Chưa có tin nhắn nào
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      Hãy gửi lời chào đầu tiên trên Orbit.
                    </p>
                  </div>
                ) : (
                  messages.map((msg, idx) => {
                    const isMine = msg.sender_id === userId;
                    const prev = messages[idx - 1];
                    const showSenderMeta =
                      !isMine && (!prev || prev.sender_id !== msg.sender_id);
                    const senderMember = activeConv.members.find(
                      (m) => m.user_id === msg.sender_id
                    );
                    const senderLabel =
                      memberNames[msg.sender_id] ||
                      msg.sender_name ||
                      "Thành viên";
                    const replied = msg.reply_to_id
                      ? messages.find((m) => m.id === msg.reply_to_id)
                      : null;
                    const actionsOpen = selectedMsgId === msg.id;

                    const reactionGroups = new Map<string, number>();
                    for (const r of msg.reactions ?? []) {
                      reactionGroups.set(
                        r.emoji,
                        (reactionGroups.get(r.emoji) ?? 0) + 1
                      );
                    }

                    return (
                      <div
                        key={msg.id}
                        className={`group flex items-end gap-2 ${
                          isMine ? "justify-end" : "justify-start"
                        }`}
                      >
                        {!isMine && (
                          <div className="w-7 shrink-0">
                            {showSenderMeta ? (
                              <Avatar
                                src={senderMember?.avatar_url}
                                name={senderLabel}
                                size="xs"
                              />
                            ) : null}
                          </div>
                        )}

                        <div
                          className={`flex max-w-[78%] flex-col sm:max-w-[68%] ${
                            isMine ? "items-end" : "items-start"
                          }`}
                        >
                          {showSenderMeta && activeConv.is_group && (
                            <span className="mb-1 ml-2 text-[11px] font-medium text-muted">
                              {senderLabel}
                            </span>
                          )}

                          {replied && (
                            <div className="mb-1 max-w-full truncate rounded-xl border border-line bg-page px-2.5 py-1 text-[11px] text-muted">
                              ↩{" "}
                              {replied.content ||
                                (replied.audio_url
                                  ? "Tin nhắn thoại"
                                  : "Hình ảnh")}
                            </div>
                          )}

                          <div className="relative flex items-center gap-1.5">
                            {isMine && (
                              <div
                                className={`items-center gap-1 ${
                                  actionsOpen ? "flex" : "hidden group-hover:flex"
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReplyTo(msg);
                                    setSelectedMsgId(null);
                                  }}
                                  className="rounded-full p-1 text-xs text-muted hover:bg-bubble-in hover:text-ink"
                                  title="Trả lời"
                                >
                                  ↩
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setReactPickerFor((cur) =>
                                      cur === msg.id ? null : msg.id
                                    )
                                  }
                                  className="rounded-full p-1 text-xs text-muted hover:bg-bubble-in hover:text-ink"
                                  title="Thả cảm xúc"
                                >
                                  ☺
                                </button>
                              </div>
                            )}

                            <div
                              onClick={() =>
                                setSelectedMsgId((cur) =>
                                  cur === msg.id ? null : msg.id
                                )
                              }
                              className={`cursor-pointer rounded-[20px] px-3.5 py-2 text-sm leading-relaxed ${
                                isMine
                                  ? "bg-cobalt text-white"
                                  : "bg-bubble-in text-ink"
                              }`}
                            >
                              {msg.image_url && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={msg.image_url}
                                  alt="Ảnh trong chat"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setLightboxUrl(msg.image_url);
                                  }}
                                  className="mb-1.5 max-h-64 max-w-full cursor-pointer rounded-2xl object-cover"
                                />
                              )}

                              {msg.audio_url && (
                                <audio
                                  controls
                                  src={msg.audio_url}
                                  onClick={(e) => e.stopPropagation()}
                                  className="mb-1 h-9 w-[210px] max-w-full"
                                />
                              )}

                              {msg.content && (
                                <p className="whitespace-pre-wrap break-words">
                                  {msg.content}
                                </p>
                              )}

                              <div
                                className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                                  isMine ? "text-white/75" : "text-muted"
                                }`}
                              >
                                {msg.vanish_at && <span>⏳</span>}
                                <span>{formatShortTime(msg.created_at)}</span>
                              </div>
                            </div>

                            {!isMine && (
                              <div
                                className={`items-center gap-1 ${
                                  actionsOpen ? "flex" : "hidden group-hover:flex"
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    setReactPickerFor((cur) =>
                                      cur === msg.id ? null : msg.id
                                    )
                                  }
                                  className="rounded-full p-1 text-xs text-muted hover:bg-bubble-in hover:text-ink"
                                  title="Thả cảm xúc"
                                >
                                  ☺
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReplyTo(msg);
                                    setSelectedMsgId(null);
                                  }}
                                  className="rounded-full p-1 text-xs text-muted hover:bg-bubble-in hover:text-ink"
                                  title="Trả lời"
                                >
                                  ↩
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Reaction Picker */}
                          {reactPickerFor === msg.id && (
                            <div className="mt-1 flex items-center gap-1 rounded-full border border-line bg-surface px-2 py-1">
                              {QUICK_REACTIONS.map((emoji) => (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => void handleReact(msg, emoji)}
                                  className="rounded-full p-1 text-sm transition hover:scale-110 hover:bg-bubble-in"
                                >
                                  {emoji}
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Active Reactions */}
                          {reactionGroups.size > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {Array.from(reactionGroups.entries()).map(
                                ([emoji, count]) => (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => void handleReact(msg, emoji)}
                                    className="rounded-full border border-line bg-surface px-2 py-0.5 text-[11px] text-ink"
                                  >
                                    {emoji} {count > 1 ? count : ""}
                                  </button>
                                )
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              {/* Reply Preview */}
              {replyTo && (
                <div className="flex items-center justify-between border-t border-line bg-page px-4 py-2 text-xs">
                  <span className="truncate text-muted">
                    Đang trả lời:{" "}
                    <strong className="text-ink">
                      {replyTo.content ||
                        (replyTo.audio_url ? "Tin nhắn thoại" : "Hình ảnh")}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setReplyTo(null)}
                    className="ml-2 text-muted hover:text-ink"
                  >
                    ✕
                  </button>
                </div>
              )}

              {/* Bottom Composer */}
              <footer className="porcelain-glass shrink-0 border-t border-line px-2.5 py-2.5 sm:px-4">
                {recording ? (
                  <div className="flex items-center justify-between gap-2 rounded-full border border-line bg-surface px-3.5 py-2">
                    <span className="text-xs font-semibold text-cobalt">
                      ● Đang ghi âm {formatRecTime(recSeconds)} / 01:00
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => finishVoiceRecording(false)}
                        className="rounded-full border border-line px-3 py-1 text-xs font-medium text-muted hover:text-ink"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        onClick={() => finishVoiceRecording(true)}
                        className="rounded-full bg-cobalt px-3.5 py-1 text-xs font-semibold text-white hover:bg-cobalt-hover"
                      >
                        Gửi thoại
                      </button>
                    </div>
                  </div>
                ) : (
                  <form
                    onSubmit={handleSendText}
                    className="flex w-full min-w-0 items-center gap-1.5 sm:gap-2"
                  >
                    <label
                      className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-cobalt transition hover:bg-cobalt-tint"
                      title="Gửi ảnh"
                    >
                      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
                        <circle cx="9" cy="9" r="2" />
                        <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
                      </svg>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImagePick}
                        disabled={uploadingImage}
                        className="hidden"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => void startVoiceRecording()}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-cobalt transition hover:bg-cobalt-tint"
                      title="Ghi âm tin nhắn thoại"
                      aria-label="Ghi âm tin nhắn thoại"
                    >
                      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                        <line x1="12" x2="12" y1="19" y2="22" />
                      </svg>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setDisappearMins((prev) => (prev ? null : 60))
                      }
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm transition ${
                        disappearMins
                          ? "bg-cobalt-tint text-cobalt"
                          : "text-muted hover:bg-bubble-in hover:text-ink"
                      }`}
                      title={
                        disappearMins
                          ? "Tin tự hủy sau 1 giờ (Bật)"
                          : "Bật tin nhắn tự hủy (1 giờ)"
                      }
                    >
                      ⏳
                    </button>

                    <input
                      type="text"
                      value={draft}
                      onChange={(e) => handleTyping(e.target.value)}
                      placeholder={
                        uploadingImage ? "Đang tải ảnh..." : "Nhắn tin..."
                      }
                      className="min-w-0 flex-1 rounded-full border border-line bg-page px-4 py-2 text-sm text-ink placeholder:text-muted outline-none transition focus:border-cobalt"
                    />

                    <button
                      type="submit"
                      disabled={sending || !draft.trim()}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-cobalt text-white transition hover:bg-cobalt-hover disabled:opacity-45"
                      aria-label="Gửi tin nhắn"
                    >
                      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="m22 2-7 20-4-9-9-4Z" />
                        <path d="M22 2 11 13" />
                      </svg>
                    </button>
                  </form>
                )}
              </footer>
            </div>

            {/* Right Info Drawer */}
            {showInfo && (
              <div className="fixed inset-0 z-40 flex justify-end bg-black/25 md:static md:inset-auto md:bg-transparent">
                <ChatInfoPanel
                  key={activeConv.id}
                  conversation={activeConv}
                  userId={userId}
                  onClose={() => setShowInfo(false)}
                  onUpdated={() => void loadConversations()}
                  onLeft={() => {
                    setShowInfo(false);
                    setActiveId(null);
                    void loadConversations();
                  }}
                />
              </div>
            )}
          </div>
        )}
      </section>

      {/* Lightbox */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightboxUrl}
            alt="Xem ảnh lớn"
            className="max-h-[90vh] max-w-[92vw] rounded-2xl object-contain"
          />
        </div>
      )}

      {/* Orbit AI Modal */}
      {activeConv && (
        <OrbitAiModal
          key={activeConv.id}
          open={aiModal.open}
          initialTab={aiModal.tab}
          conversationTitle={getConversationTitle(activeConv, userId)}
          messages={messages}
          memberNames={memberNames}
          onClose={() => setAiModal((prev) => ({ ...prev, open: false }))}
        />
      )}

      {/* New Chat / Group Modal */}
      {newChatModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]">
          <div className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-3xl border border-line bg-surface p-6 text-ink">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Cuộc trò chuyện mới</h2>
              <button
                type="button"
                onClick={() => setNewChatModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-bubble-in"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setNewChatMode("dm");
                  setModalError(null);
                }}
                className={`flex-1 rounded-full py-2 text-xs font-semibold transition ${
                  newChatMode === "dm"
                    ? "bg-cobalt text-white"
                    : "bg-bubble-in text-muted"
                }`}
              >
                Nhắn 1-1
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewChatMode("group");
                  setModalError(null);
                }}
                className={`flex-1 rounded-full py-2 text-xs font-semibold transition ${
                  newChatMode === "group"
                    ? "bg-cobalt text-white"
                    : "bg-bubble-in text-muted"
                }`}
              >
                Tạo nhóm mới
              </button>
            </div>

            {modalError && (
              <div
                className="mt-3 rounded-xl border px-3 py-2 text-xs font-medium"
                style={{
                  borderColor: "var(--danger)",
                  backgroundColor: "var(--danger-bg)",
                  color: "var(--danger)",
                }}
              >
                {modalError}
              </div>
            )}

            <form
              onSubmit={handleCreateConversation}
              className="mt-4 space-y-3"
            >
              {newChatMode === "dm" ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">
                    Email người nhận
                  </label>
                  <input
                    type="email"
                    required
                    value={dmEmail}
                    onChange={(e) => setDmEmail(e.target.value)}
                    placeholder="banbe@example.com"
                    className="w-full rounded-xl border border-line bg-page px-3.5 py-2.5 text-sm text-ink outline-none focus:border-cobalt"
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted">
                      Tên nhóm
                    </label>
                    <input
                      type="text"
                      required
                      value={groupName}
                      onChange={(e) => setGroupName(e.target.value)}
                      placeholder="VD: Hội bạn thân"
                      className="w-full rounded-xl border border-line bg-page px-3.5 py-2.5 text-sm text-ink outline-none focus:border-cobalt"
                    />
                  </div>

                  {friendsForGroup.length > 0 && (
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-muted">
                        Chọn bạn bè thêm vào nhóm ({selectedFriendIds.length})
                      </label>
                      <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-2xl border border-line bg-page p-2">
                        {friendsForGroup.map((f) => {
                          const checked = selectedFriendIds.includes(f.user_id);
                          return (
                            <button
                              key={f.user_id}
                              type="button"
                              onClick={() => toggleFriendSelection(f.user_id)}
                              className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left transition ${
                                checked ? "bg-cobalt-tint" : "hover:bg-surface"
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <Avatar
                                  src={f.avatar_url}
                                  name={f.username}
                                  size="xs"
                                />
                                <span className="truncate text-xs font-medium text-ink">
                                  {f.username}
                                </span>
                              </div>
                              <span
                                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold ${
                                  checked
                                    ? "border-cobalt bg-cobalt text-white"
                                    : "border-line bg-surface text-transparent"
                                }`}
                              >
                                ✓
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted">
                      Hoặc nhập email thành viên (tùy chọn, cách nhau dấu phẩy)
                    </label>
                    <input
                      type="text"
                      value={groupEmails}
                      onChange={(e) => setGroupEmails(e.target.value)}
                      placeholder="a@gmail.com, b@gmail.com"
                      className="w-full rounded-xl border border-line bg-page px-3.5 py-2.5 text-sm text-ink outline-none focus:border-cobalt"
                    />
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={modalBusy}
                className="w-full rounded-full bg-cobalt py-2.5 text-sm font-semibold text-white transition hover:bg-cobalt-hover disabled:opacity-60"
              >
                {modalBusy ? "Đang tạo..." : "Bắt đầu"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ChatPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-full items-center justify-center bg-page text-sm text-muted">
          Đang mở đoạn chat...
        </div>
      }
    >
      <ChatWorkspace />
    </Suspense>
  );
}
