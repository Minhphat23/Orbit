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
import {
  CallModal,
  type CallMode,
  type IncomingCallPayload,
} from "@/components/CallModal";
import { ChatInfoPanel } from "@/components/ChatInfoPanel";
import { ImageEditorModal } from "@/components/ImageEditorModal";
import {
  ListenTogetherBar,
  ListenTogetherModal,
  type ListenTrack,
} from "@/components/ListenTogetherBar";
import { MessageBubble, type SeenUser } from "@/components/MessageBubble";
import { OrbitAiModal } from "@/components/OrbitAiModal";
import { OrbitNotesBar } from "@/components/OrbitNotesBar";
import { PollCard, PollModal } from "@/components/PollModal";
import {
  ReminderBanner,
  ReminderModal,
  ScheduleMessageModal,
} from "@/components/ReminderScheduleModal";
import { StickerPicker } from "@/components/StickerPicker";
import { useOrbit } from "@/components/ThemeProvider";
import { callOrbitAi } from "@/lib/aiClient";
import {
  createGroupChat,
  deleteReminder,
  editMessage,
  fetchMessages,
  flushDueScheduledMessages,
  getChatBackgroundStyle,
  getConversationAvatar,
  getConversationTitle,
  getMemberDisplayName,
  getOrCreateMyCloud,
  isConversationArchived,
  isConversationHidden,
  isConversationPinned,
  isConversationUnread,
  isMyCloudConversation,
  listMyConversations,
  listPolls,
  listReminders,
  listScheduledMessages,
  markConversationRead,
  markViewOnceOpened,
  normalizeMessageRow,
  pinMessage,
  sendMessage,
  setLocalReadNow,
  startDirectChat,
  toggleConversationPin,
  toggleReaction,
  unsendMessage,
} from "@/lib/chat";
import {
  createChatFolder,
  deleteChatFolder,
  readChatFolders,
  type ChatFolder,
} from "@/lib/chatFolders";
import {
  isConversationLocked,
  isConversationUnlockedThisSession,
  markConversationUnlockedThisSession,
} from "@/lib/chatLock";
import { triggerConversationPush } from "@/lib/fcm";
import {
  discoverUsers,
  listMyFriendships,
  startDirectChatById,
} from "@/lib/friends";
import {
  uploadChatFile,
  uploadMultipleChatImages,
  uploadOrbitImage,
  uploadVoiceNote,
} from "@/lib/media";
import { showOrbitIncomingNotification } from "@/lib/notifications";
import { hasPinEnabled, verifyAppPin } from "@/lib/pinLock";
import { getDisplayName, isUserCurrentlyOnline } from "@/lib/profile";
import { playClickSound, playReceiveSound, playSendSound } from "@/lib/sounds";
import { supabase } from "@/lib/supabase";
import type {
  ChatPoll,
  ChatReminder,
  ConversationWithDetails,
  DiscoverableUser,
  Message,
  ScheduledMessage,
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
  if (msg.is_unsent) return "Tin nhắn đã được thu hồi";
  if (msg.view_once && msg.image_url) return "🔒 Ảnh xem 1 lần";
  if (msg.content === "[nudge]") return "👋 Đã huých bạn";
  const contactMatch = msg.content?.match(/^\[contact:([a-zA-Z0-9-]+):(.+)\]$/);
  if (contactMatch) return `🪪 Danh thiếp: ${contactMatch[2]}`;
  if (msg.audio_url) return "🎤 Tin nhắn thoại";
  if (msg.file_url) return `📎 ${msg.file_name || "Tệp đính kèm"}`;
  if (msg.location) return "📍 Đã chia sẻ vị trí";
  if (msg.attachments && msg.attachments.length > 1) {
    return `🖼️ Đã gửi ${msg.attachments.length} ảnh`;
  }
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
  const [listFilter, setListFilter] = useState<
    "all" | "unread" | "groups" | "archived"
  >("all");
  const [folders, setFolders] = useState<ChatFolder[]>([]);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [openingCloud, setOpeningCloud] = useState(false);

  // Orbit v4.0 states: Quick Image Editor, Nudge Shake, Contact Card, Per-Chat PIN, Listen Together
  const [pendingEditFile, setPendingEditFile] = useState<File | null>(null);
  const [shaking, setShaking] = useState(false);
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [pinPromptConvId, setPinPromptConvId] = useState<string | null>(null);
  const [pinPromptInput, setPinPromptInput] = useState("");
  const [pinPromptError, setPinPromptError] = useState<string | null>(null);
  const [lockVersion, setLockVersion] = useState(0);
  const [listenTrack, setListenTrack] = useState<ListenTrack | null>(null);
  const [listenModalOpen, setListenModalOpen] = useState(false);

  const [messages, setMessages] = useState<Message[]>([]);
  const [polls, setPolls] = useState<ChatPoll[]>([]);
  const [reminders, setReminders] = useState<ChatReminder[]>([]);
  const [scheduledList, setScheduledList] = useState<ScheduledMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [hasMore, setHasMore] = useState(false);

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Composer extra trays (+ menu, Sticker picker, AI Quick Replies)
  const [plusOpen, setPlusOpen] = useState(false);
  const [stickerOpen, setStickerOpen] = useState(false);
  const [smartReplies, setSmartReplies] = useState<string[]>([]);
  const [loadingReplies, setLoadingReplies] = useState(false);

  // Modals & Drawers
  const [showInfo, setShowInfo] = useState(false);
  const [pollModalOpen, setPollModalOpen] = useState(false);
  const [reminderModalOpen, setReminderModalOpen] = useState(false);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [forwardMsg, setForwardMsg] = useState<Message | null>(null);
  const [forwardingTo, setForwardingTo] = useState<string | null>(null);
  const [aiModal, setAiModal] = useState<{
    open: boolean;
    tab: "summary" | "ask";
  }>({ open: false, tab: "summary" });

  // WebRTC Voice/Video Call
  const [callState, setCallState] = useState<{
    open: boolean;
    mode: CallMode;
    direction: "outgoing" | "incoming";
    incomingOffer?: IncomingCallPayload | null;
  }>({ open: false, mode: "audio", direction: "outgoing", incomingOffer: null });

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

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const shouldSendVoiceRef = useRef(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const showToast = useCallback((text: string) => {
    setToast(text);
    setTimeout(() => {
      setToast((cur) => (cur === text ? null : cur));
    }, 2200);
  }, []);

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId]
  );

  const myMembership = useMemo(
    () => activeConv?.members.find((m) => m.user_id === userId) ?? null,
    [activeConv, userId]
  );

  const isConvMuted = Boolean(myMembership?.is_muted);

  const memberNames = useMemo(() => {
    const map: Record<string, string> = {};
    if (activeConv) {
      for (const m of activeConv.members) {
        map[m.user_id] = getMemberDisplayName(m);
      }
    }
    return map;
  }, [activeConv]);

  // Compute Seen avatars per message (latest message read by each other member)
  const seenByMessageId = useMemo(() => {
    const result = new Map<string, SeenUser[]>();
    if (!activeConv || !userId || messages.length === 0) return result;

    for (const member of activeConv.members) {
      if (member.user_id === userId || !member.last_read_at) continue;
      const readMs = new Date(member.last_read_at).getTime();
      if (Number.isNaN(readMs)) continue;

      let lastSeenId: string | null = null;
      for (const m of messages) {
        if (new Date(m.created_at).getTime() <= readMs) {
          lastSeenId = m.id;
        }
      }
      if (lastSeenId) {
        const list = result.get(lastSeenId) ?? [];
        list.push({
          user_id: member.user_id,
          name: getMemberDisplayName(member),
          avatar_url: member.avatar_url,
        });
        result.set(lastSeenId, list);
      }
    }
    return result;
  }, [activeConv, userId, messages]);

  const pinnedMessage = useMemo(() => {
    if (!activeConv?.pinned_message_id) return null;
    return messages.find((m) => m.id === activeConv.pinned_message_id) ?? null;
  }, [activeConv, messages]);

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
      setFolders(readChatFolders());
      void loadConversations();
    });
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") {
        void loadConversations();
      }
    };
    const interval = setInterval(refreshIfVisible, 9000);
    window.addEventListener("focus", refreshIfVisible);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      cancelAnimationFrame(id);
      clearInterval(interval);
      window.removeEventListener("focus", refreshIfVisible);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [loadConversations]);

  const ingestIncomingMessage = useCallback(
    (incomingRaw: Message) => {
      const normalized = normalizeMessageRow(incomingRaw);
      let wasAdded = false;
      setMessages((prev) => {
        const existsIdx = prev.findIndex((m) => m.id === normalized.id);
        if (existsIdx >= 0) {
          const next = [...prev];
          next[existsIdx] = {
            ...normalized,
            reactions: prev[existsIdx].reactions ?? normalized.reactions ?? [],
          };
          return next;
        }
        wasAdded = true;
        return [...prev, normalized];
      });
      setConversations((prev) =>
        prev
          .map((c) =>
            c.id === normalized.conversation_id
              ? {
                  ...c,
                  last_message_text: previewTextForMessage(normalized),
                  last_message_at: normalized.created_at,
                }
              : c
          )
          .sort((a, b) => b.last_message_at.localeCompare(a.last_message_at))
      );

      if (wasAdded && normalized.sender_id !== userId) {
        if (!isConvMuted) {
          playReceiveSound();
          void showOrbitIncomingNotification(
            normalized.sender_name || "Tin nhắn mới trên Orbit",
            previewTextForMessage(normalized),
            `/chat?c=${normalized.conversation_id}`
          );
        }
        if (userId) {
          void markConversationRead(normalized.conversation_id, userId);
        }
      }
      if (wasAdded) {
        setTimeout(
          () => bottomRef.current?.scrollIntoView({ behavior: "smooth" }),
          40
        );
      }
    },
    [userId, isConvMuted]
  );

  // Active conversation: 3-Layer Realtime + Polls + Incoming WebRTC Call Listener
  useEffect(() => {
    if (!activeId || !userId) return;
    let mounted = true;

    const loadPollsSafe = async () => {
      const [pList, rList, sList] = await Promise.all([
        listPolls(activeId).catch(() => []),
        listReminders(activeId).catch(() => []),
        listScheduledMessages(activeId, userId).catch(() => []),
      ]);
      if (mounted) {
        setPolls(pList);
        setReminders(rList);
        setScheduledList(sList);
      }
    };

    const syncLatest = async (isInitial = false) => {
      if (isInitial) setLoadingMsgs(true);
      try {
        const latest = await fetchMessages(activeId, { limit: 35 });
        if (!mounted) return;
        if (isInitial) {
          setMessages(latest);
          setHasMore(latest.length >= 35);
          void markConversationRead(activeId, userId);
          setTimeout(
            () => bottomRef.current?.scrollIntoView({ behavior: "auto" }),
            50
          );
        } else {
          setMessages((prev) => {
            const existingMap = new Map(prev.map((m) => [m.id, m]));
            let changed = false;
            let gotNewOtherMsg = false;
            let latestOther: Message | null = null;

            for (const item of latest) {
              const old = existingMap.get(item.id);
              if (!old) {
                existingMap.set(item.id, item);
                changed = true;
                if (item.sender_id !== userId) {
                  gotNewOtherMsg = true;
                  latestOther = item;
                }
              } else if (
                old.content !== item.content ||
                old.is_unsent !== item.is_unsent ||
                old.edited_at !== item.edited_at ||
                (old.reactions?.length ?? 0) !== (item.reactions?.length ?? 0)
              ) {
                existingMap.set(item.id, item);
                changed = true;
              }
            }

            if (!changed) return prev;
            const merged = Array.from(existingMap.values()).sort((a, b) =>
              a.created_at.localeCompare(b.created_at)
            );
            if (gotNewOtherMsg && latestOther) {
              if (!isConvMuted) {
                playReceiveSound();
                void showOrbitIncomingNotification(
                  latestOther.sender_name || "Tin nhắn mới trên Orbit",
                  previewTextForMessage(latestOther),
                  `/chat?c=${activeId}`
                );
              }
              void markConversationRead(activeId, userId);
              setTimeout(
                () => bottomRef.current?.scrollIntoView({ behavior: "smooth" }),
                40
              );
            }
            return merged;
          });
        }
      } catch (err) {
        if (mounted && isInitial) {
          setErrorBanner(
            err instanceof Error ? err.message : "Không thể tải tin nhắn."
          );
        }
      } finally {
        if (mounted && isInitial) setLoadingMsgs(false);
      }
    };

    void syncLatest(true);
    void loadPollsSafe();

    const ch = supabase
      .channel(`orbit_chat_${activeId}`, {
        config: { broadcast: { self: false } },
      })
      .on("broadcast", { event: "new_message" }, (payload) => {
        const msg = payload.payload as Message | undefined;
        if (msg?.id && msg.conversation_id === activeId) {
          ingestIncomingMessage(msg);
        }
      })
      .on("broadcast", { event: "message_updated" }, (payload) => {
        const msg = payload.payload as Message | undefined;
        if (msg?.id && msg.conversation_id === activeId) {
          ingestIncomingMessage(msg);
        }
      })
      .on("broadcast", { event: "reaction_changed" }, () => {
        void syncLatest(false);
      })
      .on("broadcast", { event: "poll_changed" }, () => {
        void loadPollsSafe();
      })
      .on("broadcast", { event: "nudge" }, (payload) => {
        const sender = payload.payload as { senderName?: string } | undefined;
        setShaking(true);
        setTimeout(() => setShaking(false), 620);
        if (typeof navigator !== "undefined" && navigator.vibrate) {
          try {
            navigator.vibrate([80, 60, 120]);
          } catch {
            // ignore
          }
        }
        if (!isConvMuted) playReceiveSound();
        showToast(`👋 ${sender?.senderName || "Ai đó"} vừa huých bạn!`);
      })
      .on("broadcast", { event: "music_sync" }, (payload) => {
        const data = payload.payload as { track?: ListenTrack | null } | undefined;
        setListenTrack(data?.track ?? null);
      })
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${activeId}`,
        },
        (payload) => {
          if (payload.new) ingestIncomingMessage(payload.new as Message);
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "message_reactions" },
        () => {
          void syncLatest(false);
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

    // Listen for incoming WebRTC calls on this conversation
    const callListenCh = supabase
      .channel(`orbit_call_${activeId}`, {
        config: { broadcast: { self: false } },
      })
      .on("broadcast", { event: "call_offer" }, (msg) => {
        const data = msg.payload as IncomingCallPayload | undefined;
        if (!mounted || !data || data.callerId === userId || !data.offer) return;
        setCallState({
          open: true,
          mode: data.mode || "audio",
          direction: "incoming",
          incomingOffer: data,
        });
      })
      .subscribe();

    const pollId = setInterval(() => {
      if (document.visibilityState === "visible") {
        void syncLatest(false);
        void flushDueScheduledMessages(userId).then((flushed) => {
          if (flushed.length > 0 && mounted) {
            void syncLatest(false);
            void loadPollsSafe();
          }
        });
      }
    }, 3500);

    const handleResume = () => {
      if (document.visibilityState === "visible") {
        void syncLatest(false);
        void loadPollsSafe();
      }
    };
    window.addEventListener("focus", handleResume);
    window.addEventListener("online", handleResume);
    document.addEventListener("visibilitychange", handleResume);

    return () => {
      mounted = false;
      clearInterval(pollId);
      window.removeEventListener("focus", handleResume);
      window.removeEventListener("online", handleResume);
      document.removeEventListener("visibilitychange", handleResume);
      setTypingUsers([]);
      setSmartReplies([]);
      setListenTrack(null);
      void supabase.removeChannel(ch);
      void supabase.removeChannel(callListenCh);
      channelRef.current = null;
    };
  }, [activeId, userId, isConvMuted, ingestIncomingMessage, showToast]);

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
      // optional
    }
  };

  const broadcastAndAppend = (sent: Message) => {
    setLocalReadNow(sent.conversation_id);
    if (channelRef.current) {
      void channelRef.current.send({
        type: "broadcast",
        event: "new_message",
        payload: sent,
      });
    }
    triggerConversationPush({
      conversationId: sent.conversation_id,
      title: activeConv?.is_group
        ? `${myDisplayName} · ${activeConv.name || "Nhóm Orbit"}`
        : myDisplayName,
      body: previewTextForMessage(sent),
      senderName: myDisplayName,
      avatarUrl: profile?.avatar_url || "",
      type: "message",
    });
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

  const sendTextDirect = async (textToSend: string) => {
    if (!activeId || !userId || !textToSend.trim() || sending) return;
    setErrorBanner(null);
    setSmartReplies([]);
    setStickerOpen(false);
    const clean = textToSend.trim();

    if (editingMsg) {
      setSending(true);
      const targetId = editingMsg.id;
      setEditingMsg(null);
      setDraft("");
      try {
        const updated = await editMessage(targetId, clean);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === targetId ? { ...updated, reactions: m.reactions } : m
          )
        );
        if (channelRef.current) {
          void channelRef.current.send({
            type: "broadcast",
            event: "message_updated",
            payload: updated,
          });
        }
        showToast("Đã sửa tin nhắn");
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : "Không thể sửa tin nhắn."
        );
      } finally {
        setSending(false);
      }
      return;
    }

    // Signal-inspired Optimistic UI (renders in 0ms, supports 1-tap retry on failure)
    const tempId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const replyId = replyTo?.id ?? null;
    const optimisticMsg: Message = {
      id: tempId,
      conversation_id: activeId,
      sender_id: userId,
      sender_name: myDisplayName,
      content: clean,
      image_url: "",
      audio_url: "",
      vanish_at: null,
      reply_to_id: replyId,
      optimisticStatus: "sending",
      created_at: new Date().toISOString(),
      reactions: [],
    };

    setDraft("");
    setReplyTo(null);
    setMessages((prev) => [...prev, optimisticMsg]);
    setTimeout(
      () => bottomRef.current?.scrollIntoView({ behavior: "smooth" }),
      20
    );

    try {
      const sent = await sendMessage({
        conversationId: activeId,
        senderId: userId,
        senderName: myDisplayName,
        content: clean,
        replyToId: replyId,
      });
      playSendSound();
      setLocalReadNow(sent.conversation_id);
      if (channelRef.current) {
        void channelRef.current.send({
          type: "broadcast",
          event: "new_message",
          payload: sent,
        });
      }
      triggerConversationPush({
        conversationId: sent.conversation_id,
        title: activeConv?.is_group
          ? `${myDisplayName} · ${activeConv.name || "Nhóm Orbit"}`
          : myDisplayName,
        body: previewTextForMessage(sent),
        senderName: myDisplayName,
        avatarUrl: profile?.avatar_url || "",
        type: "message",
      });
      setMessages((prev) => {
        const withoutTemp = prev.filter((m) => m.id !== tempId);
        return withoutTemp.some((m) => m.id === sent.id)
          ? withoutTemp
          : [...withoutTemp, sent];
      });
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
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === tempId ? { ...m, optimisticStatus: "failed" } : m
        )
      );
      setErrorBanner(err instanceof Error ? err.message : "Gửi tin thất bại.");
    }
  };

  const handleRetryFailed = useCallback(
    async (failedMsg: Message) => {
      setMessages((prev) => prev.filter((m) => m.id !== failedMsg.id));
      await sendTextDirect(failedMsg.content);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeId, userId, myDisplayName]
  );

  const handleOpenMyCloud = async () => {
    if (!userId || openingCloud) return;
    setOpeningCloud(true);
    try {
      const cloudId = await getOrCreateMyCloud(userId, userEmail);
      await loadConversations();
      setListFilter("all");
      setActiveId(cloudId);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Không thể mở Cloud của tôi."
      );
    } finally {
      setOpeningCloud(false);
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendTextDirect(draft);
  };

  // Multi-photo album (1 to 6 images); 1 image opens Orbit Quick Image Editor (#8)
  const handleImagesPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (fileList.length === 0 || !activeId || !userId) return;
    setPlusOpen(false);
    setErrorBanner(null);

    if (fileList.length === 1) {
      setPendingEditFile(fileList[0]);
      return;
    }

    setUploadingMedia(true);
    try {
      const urls = await uploadMultipleChatImages(userId, fileList);
      const sent = await sendMessage({
        conversationId: activeId,
        senderId: userId,
        senderName: myDisplayName,
        attachments: urls,
        imageUrl: urls[0],
        replyToId: replyTo?.id ?? null,
      });
      setReplyTo(null);
      playSendSound();
      broadcastAndAppend(sent);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Tải ảnh thất bại.");
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleSendEditedImage = async (editedFile: File) => {
    setPendingEditFile(null);
    if (!activeId || !userId) return;
    setUploadingMedia(true);
    setErrorBanner(null);
    try {
      const imageUrl = await uploadOrbitImage(userId, "chat", editedFile);
      const sent = await sendMessage({
        conversationId: activeId,
        senderId: userId,
        senderName: myDisplayName,
        imageUrl,
        replyToId: replyTo?.id ?? null,
      });
      setReplyTo(null);
      playSendSound();
      broadcastAndAppend(sent);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Tải ảnh thất bại.");
    } finally {
      setUploadingMedia(false);
    }
  };

  // View-Once Photo (#6)
  const handleViewOncePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !activeId || !userId) return;
    setUploadingMedia(true);
    setPlusOpen(false);
    setErrorBanner(null);
    try {
      const imageUrl = await uploadOrbitImage(userId, "chat", file);
      const sent = await sendMessage({
        conversationId: activeId,
        senderId: userId,
        senderName: myDisplayName,
        imageUrl,
        viewOnce: true,
        replyToId: replyTo?.id ?? null,
      });
      setReplyTo(null);
      playSendSound();
      broadcastAndAppend(sent);
      showToast("🔒 Đã gửi ảnh xem 1 lần");
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gửi ảnh xem 1 lần thất bại."
      );
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleOpenViewOnce = useCallback(
    async (msg: Message) => {
      if (!msg.image_url) return;
      setLightboxUrl(msg.image_url);
      if (
        userId &&
        msg.sender_id !== userId &&
        !(msg.viewed_by ?? []).includes(userId)
      ) {
        const nextViewed = [...(msg.viewed_by ?? []), userId];
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msg.id ? { ...m, viewed_by: nextViewed } : m
          )
        );
        try {
          await markViewOnceOpened(msg.id);
        } catch {
          // ignore if RPC not installed yet
        }
      }
    },
    [userId]
  );

  // Nudge / Huých (#4)
  const handleSendNudge = async () => {
    if (!activeId || !userId) return;
    setPlusOpen(false);
    try {
      const sent = await sendMessage({
        conversationId: activeId,
        senderId: userId,
        senderName: myDisplayName,
        content: "[nudge]",
      });
      playSendSound();
      broadcastAndAppend(sent);
      if (channelRef.current) {
        void channelRef.current.send({
          type: "broadcast",
          event: "nudge",
          payload: { senderName: myDisplayName },
        });
      }
      setShaking(true);
      setTimeout(() => setShaking(false), 620);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Không thể gửi huých.");
    }
  };

  // Contact Card Picker (#9)
  const handleOpenContactPicker = async () => {
    setPlusOpen(false);
    setContactModalOpen(true);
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
      // ignore
    }
  };

  const handleOpenContact = useCallback(
    async (targetUserId: string, contactName: string) => {
      try {
        const convId = await startDirectChatById(targetUserId);
        await loadConversations();
        setActiveId(convId);
        showToast(`Đã mở đoạn chat với ${contactName}`);
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : "Không thể mở đoạn chat."
        );
      }
    },
    [loadConversations, showToast]
  );

  // Listen Together (#14)
  const handleStartListen = (picked: { videoId: string; title: string }) => {
    const track: ListenTrack = {
      videoId: picked.videoId,
      title: picked.title,
      startedBy: myDisplayName,
    };
    setListenTrack(track);
    if (channelRef.current) {
      void channelRef.current.send({
        type: "broadcast",
        event: "music_sync",
        payload: { track },
      });
    }
    showToast(`🎵 Đang phát: ${picked.title}`);
  };

  const handleStopListen = () => {
    setListenTrack(null);
    if (channelRef.current) {
      void channelRef.current.send({
        type: "broadcast",
        event: "music_sync",
        payload: { track: null },
      });
    }
  };

  // Guarded Conversation Open for Per-Chat PIN Lock (#12)
  const openConversationGuarded = (convId: string) => {
    if (
      hasPinEnabled() &&
      isConversationLocked(convId) &&
      !isConversationUnlockedThisSession(convId)
    ) {
      setPinPromptConvId(convId);
      setPinPromptInput("");
      setPinPromptError(null);
      return;
    }
    setLocalReadNow(convId);
    setActiveId(convId);
    setShowInfo(false);
    setReplyTo(null);
    setEditingMsg(null);
    setPlusOpen(false);
  };

  const handleVerifyChatPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinPromptConvId) return;
    const ok = await verifyAppPin(pinPromptInput.trim());
    if (!ok) {
      setPinPromptError("Mã PIN không đúng. Vui lòng thử lại.");
      return;
    }
    markConversationUnlockedThisSession(pinPromptConvId);
    const target = pinPromptConvId;
    setPinPromptConvId(null);
    setPinPromptInput("");
    setPinPromptError(null);
    setLockVersion((v) => v + 1);
    setLocalReadNow(target);
    setActiveId(target);
    setShowInfo(false);
  };

  // File attachment (PDF, Word, ZIP <= 10MB)
  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !activeId || !userId) return;
    setUploadingMedia(true);
    setPlusOpen(false);
    setErrorBanner(null);
    try {
      const uploaded = await uploadChatFile(userId, file);
      const sent = await sendMessage({
        conversationId: activeId,
        senderId: userId,
        senderName: myDisplayName,
        fileUrl: uploaded.url,
        fileName: uploaded.name,
        fileSize: uploaded.size,
        replyToId: replyTo?.id ?? null,
      });
      setReplyTo(null);
      playSendSound();
      broadcastAndAppend(sent);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Tải tệp thất bại.");
    } finally {
      setUploadingMedia(false);
    }
  };

  // Share Location
  const handleShareLocation = () => {
    if (!activeId || !userId) return;
    setPlusOpen(false);
    if (!("geolocation" in navigator)) {
      setErrorBanner("Thiết bị không hỗ trợ định vị.");
      return;
    }
    setUploadingMedia(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const sent = await sendMessage({
            conversationId: activeId,
            senderId: userId,
            senderName: myDisplayName,
            location: {
              lat: Number(pos.coords.latitude.toFixed(6)),
              lng: Number(pos.coords.longitude.toFixed(6)),
              label: "Vị trí hiện tại của tôi",
            },
          });
          playSendSound();
          broadcastAndAppend(sent);
        } catch (err) {
          setErrorBanner(
            err instanceof Error ? err.message : "Gửi vị trí thất bại."
          );
        } finally {
          setUploadingMedia(false);
        }
      },
      () => {
        setUploadingMedia(false);
        setErrorBanner("Không thể lấy vị trí. Hãy cấp quyền GPS.");
      },
      { timeout: 10000 }
    );
  };

  // AI Smart Quick Replies
  const handleFetchSmartReplies = async () => {
    if (messages.length === 0 || loadingReplies) return;
    setPlusOpen(false);
    setLoadingReplies(true);
    setErrorBanner(null);
    try {
      const recentMessages = messages.slice(-12).map((m) => ({
        sender: memberNames[m.sender_id] || m.sender_name || "Thành viên",
        text: previewTextForMessage(m),
      }));
      const res = await callOrbitAi<{ replies: string[] }>(
        "/api/ai/smart-replies",
        { recentMessages }
      );
      setSmartReplies(res.replies ?? []);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Không thể gợi ý trả lời nhanh."
      );
    } finally {
      setLoadingReplies(false);
    }
  };

  const startVoiceRecording = async () => {
    if (!activeId || !userId || recording) return;
    setPlusOpen(false);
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
          });
          setReplyTo(null);
          playSendSound();
          broadcastAndAppend(sent);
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

  const handleReply = useCallback((msg: Message) => {
    setEditingMsg(null);
    setReplyTo(msg);
    setTimeout(() => inputRef.current?.focus(), 30);
  }, []);

  const handleCopy = useCallback(
    (msg: Message) => {
      if (!msg.content) return;
      void navigator.clipboard?.writeText(msg.content);
      showToast("Đã sao chép tin nhắn");
    },
    [showToast]
  );

  const handlePin = useCallback(
    async (msg: Message) => {
      if (!activeId) return;
      try {
        await pinMessage(activeId, msg.id);
        await loadConversations();
        showToast("Đã ghim tin nhắn");
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : "Không thể ghim tin nhắn."
        );
      }
    },
    [activeId, loadConversations, showToast]
  );

  const handleUnpin = async () => {
    if (!activeId) return;
    try {
      await pinMessage(activeId, null);
      await loadConversations();
      showToast("Đã bỏ ghim");
    } catch {
      // ignore
    }
  };

  const handleEditStart = useCallback((msg: Message) => {
    setReplyTo(null);
    setEditingMsg(msg);
    setDraft(msg.content || "");
    setTimeout(() => inputRef.current?.focus(), 30);
  }, []);

  const handleUnsend = useCallback(
    async (msg: Message) => {
      try {
        const updated = await unsendMessage(msg.id);
        setMessages((prev) =>
          prev.map((m) => (m.id === msg.id ? updated : m))
        );
        if (channelRef.current) {
          void channelRef.current.send({
            type: "broadcast",
            event: "message_updated",
            payload: updated,
          });
        }
        showToast("Đã thu hồi tin nhắn");
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : "Không thể thu hồi tin nhắn."
        );
      }
    },
    [showToast]
  );

  const handleForwardTo = async (targetConvId: string) => {
    if (!forwardMsg || !userId) return;
    setForwardingTo(targetConvId);
    try {
      await sendMessage({
        conversationId: targetConvId,
        senderId: userId,
        senderName: myDisplayName,
        content: forwardMsg.content || "",
        imageUrl: forwardMsg.image_url || "",
        audioUrl: forwardMsg.audio_url || "",
        fileUrl: forwardMsg.file_url || "",
        fileName: forwardMsg.file_name || "",
        fileSize: forwardMsg.file_size || 0,
        attachments: forwardMsg.attachments || [],
        location: forwardMsg.location || null,
      });
      setForwardMsg(null);
      showToast("Đã chuyển tiếp tin nhắn");
      void loadConversations();
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Chuyển tiếp thất bại."
      );
    } finally {
      setForwardingTo(null);
    }
  };

  const handleReact = useCallback(
    async (msg: Message, emoji: string) => {
      if (!userId || !activeId) return;
      try {
        await toggleReaction(msg.id, userId, emoji, msg.reactions);
        if (channelRef.current) {
          void channelRef.current.send({
            type: "broadcast",
            event: "reaction_changed",
            payload: { messageId: msg.id },
          });
        }
        const refreshed = await fetchMessages(activeId, { limit: 35 });
        setMessages(refreshed);
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : "Không thể thả cảm xúc."
        );
      }
    },
    [userId, activeId]
  );

  const jumpToMessage = useCallback((messageId: string) => {
    setShowInfo(false);
    const el = document.getElementById(`msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlightedId(messageId);
      setTimeout(() => setHighlightedId(null), 1800);
    }
  }, []);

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

  const [pinVersion, setPinVersion] = useState(0);

  const handleTogglePinChat = async (
    e: React.MouseEvent,
    conv: ConversationWithDetails
  ) => {
    e.stopPropagation();
    if (!userId) return;
    const nextPinned = !isConversationPinned(conv, userId);
    await toggleConversationPin(conv.id, userId, nextPinned);
    setPinVersion((v) => v + 1);
    showToast(nextPinned ? "Đã ghim đoạn chat lên đầu" : "Đã bỏ ghim đoạn chat");
    void loadConversations();
  };

  const filteredConversations = useMemo(() => {
    void pinVersion;
    void lockVersion;
    if (!userId) return [];
    const q = search.trim().toLowerCase();
    const activeFolder = activeFolderId
      ? folders.find((f) => f.id === activeFolderId) ?? null
      : null;

    const list = conversations.filter((c) => {
      const archivedOrHidden =
        isConversationArchived(c, userId) || isConversationHidden(c, userId);

      if (activeFolder) {
        if (!activeFolder.conversationIds.includes(c.id)) return false;
      } else if (listFilter === "archived") {
        if (!archivedOrHidden) return false;
      } else {
        if (archivedOrHidden) return false;
        if (listFilter === "unread" && !isConversationUnread(c, userId)) {
          return false;
        }
        if (listFilter === "groups" && !c.is_group) {
          return false;
        }
      }

      if (q) {
        return getConversationTitle(c, userId).toLowerCase().includes(q);
      }
      return true;
    });

    return list.sort((a, b) => {
      const aPin = isConversationPinned(a, userId) ? 1 : 0;
      const bPin = isConversationPinned(b, userId) ? 1 : 0;
      if (aPin !== bPin) return bPin - aPin;
      return (b.last_message_at || b.created_at).localeCompare(
        a.last_message_at || a.created_at
      );
    });
  }, [
    conversations,
    search,
    userId,
    pinVersion,
    lockVersion,
    listFilter,
    activeFolderId,
    folders,
  ]);

  // @mention suggestions for group chats
  const mentionSuggestions = useMemo(() => {
    if (!activeConv?.is_group) return [];
    const match = draft.match(/(?:^|\s)@([^\s@]*)$/);
    if (!match) return [];
    const q = match[1].toLowerCase();
    const candidates = [
      { id: "all", label: "tất_cả", sub: "Nhắc toàn bộ nhóm" },
      ...activeConv.members
        .filter((m) => m.user_id !== userId)
        .map((m) => ({
          id: m.user_id,
          label: getMemberDisplayName(m),
          sub: m.user_email || "",
        })),
    ];
    return candidates.filter((c) => c.label.toLowerCase().includes(q)).slice(0, 5);
  }, [activeConv, draft, userId]);

  const insertMention = (label: string) => {
    setDraft((prev) => prev.replace(/(^|\s)@([^\s@]*)$/, `$1@${label} `));
    inputRef.current?.focus();
  };

  if (!userId) return null;

  return (
    <div className="flex h-full w-full overflow-hidden bg-page">
      {/* Left Sidebar: Notes + Conversation List */}
      <section
        className={`flex h-full w-full shrink-0 flex-col border-r border-line bg-surface md:w-[320px] lg:w-[350px] ${
          activeId ? "hidden md:flex" : "flex"
        }`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between px-4 pt-[env(safe-area-inset-top)]">
          <h1 className="text-xl font-bold tracking-tight text-ink">
            Đoạn chat
          </h1>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleOpenMyCloud()}
              disabled={openingCloud}
              className="flex h-9 items-center gap-1 rounded-full border border-line bg-page px-2.5 text-xs font-semibold text-cobalt transition hover:bg-cobalt-tint disabled:opacity-50"
              title="Cloud của tôi (lưu ảnh, tệp & ghi chú cá nhân)"
            >
              <span>☁️</span>
              <span className="hidden sm:inline">Cloud</span>
            </button>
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
        </div>

        <div className="px-4 pb-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm kiếm trên Orbit..."
            className="w-full rounded-full border border-line bg-page px-4 py-2 text-sm text-ink placeholder:text-muted outline-none transition focus:border-cobalt"
          />
        </div>

        {/* Zalo / Messenger Filter Tabs + Custom Folders (#11) */}
        <div className="flex items-center gap-1.5 overflow-x-auto px-4 pb-2">
          {(
            [
              { id: "all", label: "Tất cả" },
              { id: "unread", label: "Chưa đọc" },
              { id: "groups", label: "Nhóm" },
              { id: "archived", label: "Lưu trữ" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setActiveFolderId(null);
                setListFilter(f.id);
              }}
              className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                !activeFolderId && listFilter === f.id
                  ? "bg-cobalt text-white"
                  : "border border-line bg-page text-muted hover:text-ink"
              }`}
            >
              {f.label}
            </button>
          ))}
          {folders.map((folder) => (
            <button
              key={folder.id}
              type="button"
              onClick={() => setActiveFolderId(folder.id)}
              className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                activeFolderId === folder.id
                  ? "bg-cobalt text-white"
                  : "border border-line bg-page text-muted hover:text-ink"
              }`}
            >
              📁 {folder.name}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setFolderModalOpen(true)}
            className="shrink-0 rounded-full border border-dashed border-line bg-page px-2.5 py-1 text-[11px] font-semibold text-cobalt transition hover:border-cobalt"
            title="Quản lý thư mục chat"
          >
            + Thư mục
          </button>
        </div>

        {/* Feature #5: 24h Orbit Notes Bar */}
        <OrbitNotesBar
          userId={userId}
          userAvatar={profile?.avatar_url}
          userName={myDisplayName}
        />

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
                const lockedMasked =
                  hasPinEnabled() &&
                  isConversationLocked(conv.id) &&
                  !isConversationUnlockedThisSession(conv.id);
                const preview = lockedMasked
                  ? "🔒 Tin nhắn đã khóa"
                  : conv.last_message_text?.trim() || "Bắt đầu cuộc trò chuyện";
                const muted = Boolean(
                  conv.members.find((m) => m.user_id === userId)?.is_muted
                );
                const pinned = isConversationPinned(conv, userId);
                const unread = !selected && isConversationUnread(conv, userId);
                const otherMember = !conv.is_group
                  ? conv.members.find((m) => m.user_id !== userId)
                  : null;
                const otherOnline = isMyCloudConversation(conv, userId)
                  ? true
                  : isUserCurrentlyOnline(
                      otherMember?.show_online,
                      otherMember?.last_seen_at
                    );

                return (
                  <div
                    key={conv.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => openConversationGuarded(conv.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        openConversationGuarded(conv.id);
                      }
                    }}
                    className={`group flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${
                      selected ? "bg-cobalt-tint" : "hover:bg-page"
                    }`}
                  >
                    <Avatar
                      src={avatar}
                      name={title}
                      size="lg"
                      online={!conv.is_group && otherOnline}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`truncate text-sm ${
                            selected
                              ? "font-bold text-cobalt"
                              : unread
                                ? "font-bold text-ink"
                                : "font-semibold text-ink"
                          }`}
                        >
                          {lockedMasked
                            ? "🔒 "
                            : isMyCloudConversation(conv, userId)
                              ? "☁️ "
                              : pinned
                                ? "📌 "
                                : ""}
                          {title}
                        </span>
                        <span
                          className={`shrink-0 text-[11px] ${
                            unread ? "font-semibold text-cobalt" : "text-muted"
                          }`}
                        >
                          {muted ? "🔕 " : ""}
                          {formatListTime(conv.last_message_at || conv.created_at)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <p
                          className={`truncate text-xs ${
                            unread ? "font-semibold text-ink" : "text-muted"
                          }`}
                        >
                          {preview}
                        </p>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {(conv.streak_days ?? 0) > 0 && (
                            <span className="rounded-full bg-cobalt-tint px-1.5 py-0.5 text-[10px] font-semibold text-cobalt">
                              🔥 {conv.streak_days}
                            </span>
                          )}
                          {unread && (
                            <span
                              aria-label="Chưa đọc"
                              className="h-2.5 w-2.5 rounded-full bg-cobalt"
                            />
                          )}
                          <button
                            type="button"
                            onClick={(e) => void handleTogglePinChat(e, conv)}
                            title={pinned ? "Bỏ ghim" : "Ghim lên đầu"}
                            className={`rounded-full p-1 text-[11px] transition ${
                              pinned
                                ? "text-cobalt"
                                : "text-muted opacity-0 group-hover:opacity-100"
                            }`}
                          >
                            📌
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Right Main Chat Pane */}
      <section
        className={`flex min-w-0 flex-1 flex-col bg-page ${
          activeId
            ? "fixed inset-0 z-30 flex md:static md:inset-auto md:z-auto"
            : "hidden md:flex"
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
              className={`relative flex min-w-0 flex-1 flex-col bg-surface ${
                shaking ? "animate-orbit-nudge" : ""
              }`}
              style={getChatBackgroundStyle(activeConv.wallpaper)}
            >
              {/* Frosted Porcelain Header */}
              <header className="porcelain-glass z-10 flex min-h-16 shrink-0 items-center justify-between gap-2 border-b border-line px-2.5 pt-[env(safe-area-inset-top)] sm:px-4">
                <div className="flex min-w-0 items-center gap-2 py-2">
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

                  {(() => {
                    const otherM = !activeConv.is_group
                      ? activeConv.members.find((m) => m.user_id !== userId)
                      : null;
                    const isCloud = isMyCloudConversation(activeConv, userId);
                    const isOnline = isCloud
                      ? true
                      : isUserCurrentlyOnline(
                          otherM?.show_online,
                          otherM?.last_seen_at
                        );
                    return (
                      <>
                        <Avatar
                          src={getConversationAvatar(activeConv, userId)}
                          name={getConversationTitle(activeConv, userId)}
                          size="md"
                          online={!activeConv.is_group && isOnline}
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
                                : isCloud
                                  ? "Cloud riêng tư của bạn"
                                  : isOnline
                                    ? "Đang hoạt động"
                                    : "Không hoạt động"}
                          </p>
                        </div>
                      </>
                    );
                  })()}
                </div>

                {/* Header Action Buttons (Voice Call, Video Call, AI, Info) */}
                <div className="flex shrink-0 items-center gap-1">
                  {!activeConv.is_group && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setCallState({
                            open: true,
                            mode: "audio",
                            direction: "outgoing",
                            incomingOffer: null,
                          })
                        }
                        className="flex h-9 w-9 items-center justify-center rounded-full text-cobalt transition hover:bg-cobalt-tint"
                        title="Gọi thoại"
                        aria-label="Gọi thoại"
                      >
                        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setCallState({
                            open: true,
                            mode: "video",
                            direction: "outgoing",
                            incomingOffer: null,
                          })
                        }
                        className="flex h-9 w-9 items-center justify-center rounded-full text-cobalt transition hover:bg-cobalt-tint"
                        title="Gọi video"
                        aria-label="Gọi video"
                      >
                        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" />
                          <rect x="2" y="6" width="14" height="12" rx="2" />
                        </svg>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setAiModal({ open: true, tab: "summary" })}
                    className="rounded-full border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-cobalt transition hover:bg-cobalt-tint"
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

              {/* Feature #14 (v4): Listen Together Bar */}
              <ListenTogetherBar
                track={listenTrack}
                onStop={handleStopListen}
              />

              {/* Feature #4: Pinned Message Bar */}
              {pinnedMessage && !pinnedMessage.is_unsent && (
                <div className="flex items-center justify-between gap-2 border-b border-line bg-page px-3.5 py-2 text-xs">
                  <button
                    type="button"
                    onClick={() => jumpToMessage(pinnedMessage.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <span className="shrink-0 font-semibold text-cobalt">
                      📌 Đã ghim:
                    </span>
                    <span className="truncate text-ink">
                      {previewTextForMessage(pinnedMessage)}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleUnpin()}
                    className="shrink-0 text-muted hover:text-ink"
                    title="Bỏ ghim"
                  >
                    ✕
                  </button>
                </div>
              )}

              {/* Feature #7 (v3): Zalo-style Reminder Banner */}
              <ReminderBanner
                reminders={reminders}
                onDelete={(id) => {
                  void deleteReminder(id);
                  setReminders((prev) => prev.filter((r) => r.id !== id));
                }}
              />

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

              {/* Toast notification */}
              {toast && (
                <div className="pointer-events-none absolute top-20 left-1/2 z-40 -translate-x-1/2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-semibold text-cobalt">
                  {toast}
                </div>
              )}

              {/* Messages & Active Polls Stream */}
              <div className="flex-1 space-y-2.5 overflow-x-hidden overflow-y-auto px-3 pt-10 pb-4 sm:px-5">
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

                {/* Feature #3: Group Polls */}
                {polls.length > 0 && (
                  <div className="space-y-2 pb-2">
                    {polls.slice(0, 2).map((poll) => (
                      <PollCard
                        key={poll.id}
                        poll={poll}
                        userId={userId}
                        onVoted={async () => {
                          const pList = await listPolls(activeConv.id).catch(
                            () => []
                          );
                          setPolls(pList);
                          if (channelRef.current) {
                            void channelRef.current.send({
                              type: "broadcast",
                              event: "poll_changed",
                              payload: {},
                            });
                          }
                        }}
                      />
                    ))}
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
                    const repliedMsg = msg.reply_to_id
                      ? messages.find((m) => m.id === msg.reply_to_id)
                      : null;

                    return (
                      <MessageBubble
                        key={msg.id}
                        msg={msg}
                        currentUserId={userId}
                        isMine={isMine}
                        isGroup={activeConv.is_group}
                        showSenderMeta={showSenderMeta}
                        senderLabel={senderLabel}
                        senderAvatar={senderMember?.avatar_url}
                        repliedMsg={repliedMsg}
                        seenBy={seenByMessageId.get(msg.id) ?? []}
                        highlighted={highlightedId === msg.id}
                        onReply={handleReply}
                        onReact={handleReact}
                        onImageClick={setLightboxUrl}
                        onOpenViewOnce={(m) => void handleOpenViewOnce(m)}
                        onOpenContact={(uid, name) =>
                          void handleOpenContact(uid, name)
                        }
                        onCopy={handleCopy}
                        onForward={setForwardMsg}
                        onPin={handlePin}
                        onEdit={handleEditStart}
                        onUnsend={handleUnsend}
                        onRetry={handleRetryFailed}
                        onCallBack={(mode) =>
                          setCallState({
                            open: true,
                            mode,
                            direction: "outgoing",
                            incomingOffer: null,
                          })
                        }
                      />
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              {/* Feature #14: AI Smart Quick Replies Bar */}
              {smartReplies.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto border-t border-line bg-page px-3 py-2">
                  {smartReplies.map((replyText, idx) => (
                    <button
                      key={`${replyText}_${idx}`}
                      type="button"
                      onClick={() => void sendTextDirect(replyText)}
                      className="shrink-0 rounded-full border border-cobalt/30 bg-cobalt-tint px-3 py-1 text-xs font-medium text-cobalt transition hover:bg-cobalt hover:text-white"
                    >
                      {replyText}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setSmartReplies([])}
                    className="ml-auto shrink-0 px-1.5 text-xs text-muted hover:text-ink"
                  >
                    ✕
                  </button>
                </div>
              )}

              {/* Reply or Edit Preview */}
              {(replyTo || editingMsg) && (
                <div className="flex items-center justify-between border-t border-line bg-page px-4 py-2 text-xs">
                  <span className="truncate text-muted">
                    {editingMsg ? (
                      <>
                        Đang sửa tin nhắn:{" "}
                        <strong className="text-cobalt">
                          {editingMsg.content}
                        </strong>
                      </>
                    ) : replyTo ? (
                      <>
                        Đang trả lời{" "}
                        <strong className="text-ink">
                          {replyTo.sender_id === userId
                            ? "chính mình"
                            : memberNames[replyTo.sender_id] ||
                              replyTo.sender_name ||
                              "thành viên"}
                        </strong>
                        : {previewTextForMessage(replyTo)}
                      </>
                    ) : null}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setReplyTo(null);
                      setEditingMsg(null);
                      setDraft("");
                    }}
                    className="ml-2 text-muted hover:text-ink"
                  >
                    ✕
                  </button>
                </div>
              )}

              {/* @mention Autocomplete Bar for Group Chats */}
              {mentionSuggestions.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto border-t border-line bg-page px-3 py-2">
                  {mentionSuggestions.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => insertMention(m.label)}
                      className="shrink-0 rounded-full border border-cobalt/30 bg-cobalt-tint px-3 py-1 text-xs font-semibold text-cobalt transition hover:bg-cobalt hover:text-white"
                    >
                      @{m.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Orbit Sticker Picker */}
              {stickerOpen && (
                <div className="border-t border-line bg-page px-3 py-2.5">
                  <StickerPicker
                    open={stickerOpen}
                    onSelect={(token) => void sendTextDirect(token)}
                    onClose={() => setStickerOpen(false)}
                  />
                </div>
              )}

              {/* Plus Attachment Sheet (Files, View-Once, Nudge, Contact, Music, Location, Poll, Reminder, Schedule, AI Replies) */}
              {plusOpen && (
                <div className="grid grid-cols-5 gap-2 border-t border-line bg-page px-3 py-3 text-center text-[11px] font-medium text-ink">
                  <label className="flex cursor-pointer flex-col items-center gap-1 rounded-2xl border border-line bg-surface p-2 transition hover:border-cobalt/50">
                    <span className="text-base">📎</span>
                    <span className="truncate">Tệp</span>
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.zip,.txt"
                      onChange={handleFilePick}
                      disabled={uploadingMedia}
                      className="hidden"
                    />
                  </label>
                  <label className="flex cursor-pointer flex-col items-center gap-1 rounded-2xl border border-line bg-surface p-2 transition hover:border-cobalt/50">
                    <span className="text-base">🔒</span>
                    <span className="truncate">Ảnh 1 lần</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleViewOncePick}
                      disabled={uploadingMedia}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleSendNudge()}
                    className="flex flex-col items-center gap-1 rounded-2xl border border-line bg-surface p-2 transition hover:border-cobalt/50"
                  >
                    <span className="text-base">👋</span>
                    <span className="truncate">Huých</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleOpenContactPicker()}
                    className="flex flex-col items-center gap-1 rounded-2xl border border-line bg-surface p-2 transition hover:border-cobalt/50"
                  >
                    <span className="text-base">🪪</span>
                    <span className="truncate">Danh thiếp</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlusOpen(false);
                      setListenModalOpen(true);
                    }}
                    className="flex flex-col items-center gap-1 rounded-2xl border border-line bg-surface p-2 transition hover:border-cobalt/50"
                  >
                    <span className="text-base">🎵</span>
                    <span className="truncate">Nghe chung</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleShareLocation}
                    disabled={uploadingMedia}
                    className="flex flex-col items-center gap-1 rounded-2xl border border-line bg-surface p-2 transition hover:border-cobalt/50"
                  >
                    <span className="text-base">📍</span>
                    <span className="truncate">Vị trí</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlusOpen(false);
                      setPollModalOpen(true);
                    }}
                    className="flex flex-col items-center gap-1 rounded-2xl border border-line bg-surface p-2 transition hover:border-cobalt/50"
                  >
                    <span className="text-base">📊</span>
                    <span className="truncate">Bình chọn</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlusOpen(false);
                      setReminderModalOpen(true);
                    }}
                    className="flex flex-col items-center gap-1 rounded-2xl border border-line bg-surface p-2 transition hover:border-cobalt/50"
                  >
                    <span className="text-base">⏰</span>
                    <span className="truncate">Nhắc hẹn</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlusOpen(false);
                      setScheduleModalOpen(true);
                    }}
                    className="flex flex-col items-center gap-1 rounded-2xl border border-line bg-surface p-2 transition hover:border-cobalt/50"
                  >
                    <span className="text-base">🗓️</span>
                    <span className="truncate">
                      Hẹn gửi{scheduledList.length > 0 ? ` (${scheduledList.length})` : ""}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleFetchSmartReplies()}
                    disabled={loadingReplies}
                    className="flex flex-col items-center gap-1 rounded-2xl border border-line bg-surface p-2 transition hover:border-cobalt/50"
                  >
                    <span className="text-base">✨</span>
                    <span className="truncate">
                      {loadingReplies ? "..." : "Gợi ý AI"}
                    </span>
                  </button>
                </div>
              )}

              {/* Bottom Composer */}
              <footer className="porcelain-glass shrink-0 border-t border-line px-2.5 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] sm:px-4">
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
                    className="flex w-full min-w-0 items-center gap-1 sm:gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => setPlusOpen((prev) => !prev)}
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition ${
                        plusOpen
                          ? "bg-cobalt text-white"
                          : "text-cobalt hover:bg-cobalt-tint"
                      }`}
                      title="Thêm (Tệp, Vị trí, Bình chọn, Gợi ý AI)"
                      aria-label="Mở tiện ích đính kèm"
                    >
                      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 5v14M5 12h14" />
                      </svg>
                    </button>

                    <label
                      className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-cobalt transition hover:bg-cobalt-tint"
                      title="Gửi 1 hoặc nhiều ảnh (tối đa 6 ảnh)"
                    >
                      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
                        <circle cx="9" cy="9" r="2" />
                        <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
                      </svg>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={handleImagesPick}
                        disabled={uploadingMedia}
                        className="hidden"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        setPlusOpen(false);
                        setStickerOpen((prev) => !prev);
                      }}
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base transition ${
                        stickerOpen
                          ? "bg-cobalt text-white"
                          : "text-cobalt hover:bg-cobalt-tint"
                      }`}
                      title="Sticker Orbit"
                      aria-label="Mở bộ Sticker Orbit"
                    >
                      ☺
                    </button>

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

                    <input
                      ref={inputRef}
                      type="text"
                      value={draft}
                      onChange={(e) => handleTyping(e.target.value)}
                      placeholder={
                        uploadingMedia
                          ? "Đang tải lên..."
                          : editingMsg
                            ? "Sửa nội dung..."
                            : "Nhắn tin..."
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
                  onUpdated={() => {
                    setFolders(readChatFolders());
                    setLockVersion((v) => v + 1);
                    void loadConversations();
                  }}
                  onImageClick={setLightboxUrl}
                  onJumpToMessage={jumpToMessage}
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

      {/* Quick Image Editor Modal (#8) */}
      <ImageEditorModal
        file={pendingEditFile}
        onCancel={() => setPendingEditFile(null)}
        onSend={(edited) => void handleSendEditedImage(edited)}
      />

      {/* Listen Together Modal (#14) */}
      <ListenTogetherModal
        open={listenModalOpen}
        onClose={() => setListenModalOpen(false)}
        onStart={handleStartListen}
      />

      {/* Contact Card Picker Modal (#9) */}
      {contactModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]">
          <div className="max-h-[75vh] w-full max-w-sm overflow-y-auto rounded-3xl border border-line bg-surface p-5 text-ink">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">Gửi danh thiếp bạn bè</h2>
              <button
                type="button"
                onClick={() => setContactModalOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-bubble-in"
              >
                ✕
              </button>
            </div>
            <div className="mt-3 space-y-1.5">
              {friendsForGroup.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted">
                  Chưa có bạn bè nào để gửi danh thiếp.
                </p>
              ) : (
                friendsForGroup.map((f) => (
                  <div
                    key={f.user_id}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-page px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Avatar src={f.avatar_url} name={f.username} size="sm" />
                      <span className="truncate text-xs font-semibold text-ink">
                        {f.username}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setContactModalOpen(false);
                        void sendTextDirect(`[contact:${f.user_id}:${f.username}]`);
                      }}
                      className="shrink-0 rounded-full bg-cobalt px-3 py-1 text-[11px] font-semibold text-white hover:bg-cobalt-hover"
                    >
                      Gửi
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Custom Chat Folders Modal (#11) */}
      {folderModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rounded-3xl border border-line bg-surface p-5 text-ink">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">Thư mục trò chuyện</h2>
              <button
                type="button"
                onClick={() => setFolderModalOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-bubble-in"
              >
                ✕
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newFolderName.trim()) return;
                const next = createChatFolder(newFolderName);
                setFolders(next);
                setNewFolderName("");
              }}
              className="mt-3 flex gap-2"
            >
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="VD: Gia đình, Lớp học, Game..."
                maxLength={24}
                className="min-w-0 flex-1 rounded-xl border border-line bg-page px-3 py-2 text-xs text-ink outline-none focus:border-cobalt"
              />
              <button
                type="submit"
                className="shrink-0 rounded-xl bg-cobalt px-3.5 py-2 text-xs font-semibold text-white hover:bg-cobalt-hover"
              >
                Tạo
              </button>
            </form>
            <p className="mt-2 text-[11px] text-muted">
              Để thêm một đoạn chat vào thư mục, mở mục Thông tin (ⓘ) trong đoạn chat đó.
            </p>
            <div className="mt-3 space-y-1.5">
              {folders.length === 0 ? (
                <p className="py-3 text-center text-xs text-muted">
                  Chưa có thư mục nào.
                </p>
              ) : (
                folders.map((fld) => (
                  <div
                    key={fld.id}
                    className="flex items-center justify-between rounded-2xl border border-line bg-page px-3 py-2 text-xs"
                  >
                    <span className="font-semibold text-ink">
                      📁 {fld.name}{" "}
                      <span className="font-normal text-muted">
                        ({fld.conversationIds.length})
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = deleteChatFolder(fld.id);
                        setFolders(next);
                        if (activeFolderId === fld.id) setActiveFolderId(null);
                      }}
                      className="text-[11px] font-semibold"
                      style={{ color: "var(--danger)" }}
                    >
                      Xóa
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Per-Chat PIN Unlock Modal (#12) */}
      {pinPromptConvId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-xs rounded-3xl border border-line bg-surface p-5 text-ink">
            <h2 className="text-sm font-bold text-ink">🔒 Đoạn chat riêng tư</h2>
            <p className="mt-1 text-xs text-muted">
              Nhập mã PIN 4 số của bạn để mở đoạn chat này.
            </p>
            <form onSubmit={(e) => void handleVerifyChatPin(e)} className="mt-3 space-y-3">
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                autoFocus
                value={pinPromptInput}
                onChange={(e) => {
                  setPinPromptInput(e.target.value.replace(/\D/g, "").slice(0, 4));
                  setPinPromptError(null);
                }}
                placeholder="••••"
                className="w-full rounded-xl border border-line bg-page px-4 py-2.5 text-center text-lg font-bold tracking-[0.4em] text-ink outline-none focus:border-cobalt"
              />
              {pinPromptError && (
                <p className="text-center text-xs" style={{ color: "var(--danger)" }}>
                  {pinPromptError}
                </p>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPinPromptConvId(null)}
                  className="flex-1 rounded-full border border-line bg-page py-2 text-xs font-semibold text-muted"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={pinPromptInput.length !== 4}
                  className="flex-1 rounded-full bg-cobalt py-2 text-xs font-semibold text-white hover:bg-cobalt-hover disabled:opacity-50"
                >
                  Mở khóa
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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

      {/* Group Poll Modal */}
      {activeConv && (
        <PollModal
          open={pollModalOpen}
          conversationId={activeConv.id}
          userId={userId}
          onClose={() => setPollModalOpen(false)}
          onCreated={(poll) => {
            setPolls((prev) => [poll, ...prev]);
            if (channelRef.current) {
              void channelRef.current.send({
                type: "broadcast",
                event: "poll_changed",
                payload: {},
              });
            }
          }}
        />
      )}

      {/* Zalo-style Reminder Modal */}
      {activeConv && (
        <ReminderModal
          open={reminderModalOpen}
          conversationId={activeConv.id}
          userId={userId}
          onClose={() => setReminderModalOpen(false)}
          onCreated={(r) => {
            setReminders((prev) => [...prev, r]);
            showToast("Đã tạo nhắc hẹn");
          }}
        />
      )}

      {/* Zulip/Telegram-style Schedule Message Modal */}
      {activeConv && (
        <ScheduleMessageModal
          open={scheduleModalOpen}
          conversationId={activeConv.id}
          userId={userId}
          senderName={myDisplayName}
          scheduledList={scheduledList}
          onClose={() => setScheduleModalOpen(false)}
          onChanged={async () => {
            const list = await listScheduledMessages(activeConv.id, userId).catch(
              () => []
            );
            setScheduledList(list);
          }}
        />
      )}

      {/* WebRTC Voice & Video Call Modal */}
      {activeConv && callState.open && (
        <CallModal
          open={callState.open}
          mode={callState.mode}
          direction={callState.direction}
          conversationId={activeConv.id}
          peerUserId={
            callState.incomingOffer?.callerId ||
            activeConv.members.find((m) => m.user_id !== userId)?.user_id ||
            null
          }
          peerName={
            callState.incomingOffer?.callerName ||
            getConversationTitle(activeConv, userId)
          }
          peerAvatar={
            callState.incomingOffer?.callerAvatar ||
            getConversationAvatar(activeConv, userId)
          }
          myUserId={userId}
          myName={myDisplayName}
          myAvatar={profile?.avatar_url}
          incomingOffer={callState.incomingOffer}
          onMissedCall={() => {
            void sendTextDirect(
              callState.mode === "video"
                ? "📹 Cuộc gọi video nhỡ"
                : "📞 Cuộc gọi thoại nhỡ"
            );
          }}
          onClose={() =>
            setCallState((prev) => ({
              ...prev,
              open: false,
              incomingOffer: null,
            }))
          }
        />
      )}

      {/* Forward Message Modal */}
      {forwardMsg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]">
          <div className="max-h-[80vh] w-full max-w-sm overflow-y-auto rounded-3xl border border-line bg-surface p-5 text-ink">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">Chuyển tiếp tin nhắn</h2>
              <button
                type="button"
                onClick={() => setForwardMsg(null)}
                className="flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-bubble-in"
              >
                ✕
              </button>
            </div>
            <p className="mt-2 truncate rounded-xl border border-line bg-page px-3 py-2 text-xs text-muted">
              {previewTextForMessage(forwardMsg)}
            </p>
            <div className="mt-3 space-y-1.5">
              {conversations.map((c) => {
                const t = getConversationTitle(c, userId);
                return (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-page px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Avatar
                        src={getConversationAvatar(c, userId)}
                        name={t}
                        size="sm"
                      />
                      <span className="truncate text-xs font-semibold text-ink">
                        {t}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={forwardingTo === c.id}
                      onClick={() => void handleForwardTo(c.id)}
                      className="shrink-0 rounded-full bg-cobalt px-3 py-1 text-[11px] font-semibold text-white hover:bg-cobalt-hover disabled:opacity-50"
                    >
                      {forwardingTo === c.id ? "..." : "Gửi"}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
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
