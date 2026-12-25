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
import type { RealtimeChannel } from "@supabase/supabase-js";
import { ChatInfoPanel } from "@/components/ChatInfoPanel";
import { ChatMusicModal } from "@/components/ChatMusicModal";
import { useTheme } from "@/components/ThemeProvider";
import { postAiJson } from "@/lib/aiClient";
import {
  createGroupConversation,
  getWallpaperStyle,
  joinGroupConversationByCode,
  listMessages,
  listMyConversations,
  sendMessage,
  startDirectChatByEmail,
  type ConversationWithMembers,
} from "@/lib/chat";
import { uploadCompressedMedia, uploadVoiceNote } from "@/lib/media";
import { getDisplayName, getProfilesMap } from "@/lib/profile";
import { listUserProjects } from "@/lib/projects";
import { playClick, playSuccess } from "@/lib/sounds";
import { supabase } from "@/lib/supabase";
import type {
  ChatMessage,
  Conversation,
  ProjectWithProgress,
  UserProfile,
} from "@/types/database";

type SidebarAction = "dm" | "group" | "join" | null;

interface PresencePayload {
  userId?: string;
  name?: string;
  typing?: boolean;
}

function formatChatTime(iso: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  return isSameDay
    ? date.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });
}

function formatRecordingTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function getConversationDisplay(
  conv: ConversationWithMembers,
  currentUserId: string,
  profilesMap: Record<string, UserProfile>
): { title: string; avatarUrl: string; otherUserId: string | null } {
  if (conv.is_group) {
    return {
      title: conv.name || "Nhóm chat",
      avatarUrl: conv.avatar_url || "",
      otherUserId: null,
    };
  }
  const other =
    conv.members.find((m) => m.user_id !== currentUserId) ?? conv.members[0];
  const otherProfile = other ? profilesMap[other.user_id] : undefined;
  return {
    title: getDisplayName(otherProfile, other?.user_email),
    avatarUrl: otherProfile?.avatar_url || "",
    otherUserId: other?.user_id ?? null,
  };
}

function AvatarBadge({
  url,
  title,
  online,
  size = "md",
  isGroup = false,
}: {
  url: string;
  title: string;
  online?: boolean;
  size?: "sm" | "md";
  isGroup?: boolean;
}) {
  const dim = size === "sm" ? "h-9 w-9 text-xs" : "h-11 w-11 text-sm";
  const initial = title.trim().charAt(0).toUpperCase() || (isGroup ? "G" : "S");

  return (
    <div className={`relative shrink-0 ${dim}`}>
      {url ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt={title}
            className="h-full w-full rounded-full object-cover ring-2 ring-white/70"
          />
        </>
      ) : (
        <div
          className={`flex h-full w-full items-center justify-center rounded-full font-bold text-white ring-2 ring-white/70 ${
            isGroup
              ? "bg-gradient-to-br from-fuchsia-500 to-indigo-600"
              : "bg-gradient-to-br from-indigo-500 to-sky-500"
          }`}
        >
          {initial}
        </div>
      )}
      {online ? (
        <span
          title="Đang online"
          className="absolute right-0 bottom-0 h-3 w-3 rounded-full border-2 border-white bg-emerald-500 shadow-xs"
        />
      ) : null}
    </div>
  );
}

export default function ProjectChatPage() {
  const { userId, userEmail, profile } = useTheme();
  const myDisplayName = getDisplayName(profile, userEmail);

  const [conversations, setConversations] = useState<ConversationWithMembers[]>(
    []
  );
  const [profilesMap, setProfilesMap] = useState<Record<string, UserProfile>>(
    {}
  );
  const [userProjects, setUserProjects] = useState<ProjectWithProgress[]>([]);
  const [loadingConvs, setLoadingConvs] = useState(true);

  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [showInfo, setShowInfo] = useState(false);
  const [aiMenuOpen, setAiMenuOpen] = useState(false);
  const [musicOpen, setMusicOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // Sidebar quick-action popovers
  const [sidebarAction, setSidebarAction] = useState<SidebarAction>(null);
  const [dmEmail, setDmEmail] = useState("");
  const [groupName, setGroupName] = useState("");
  const [groupProjectId, setGroupProjectId] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Active conversation messages
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  // Composer state
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingVoice, setUploadingVoice] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [vanishMode, setVanishMode] = useState(false);
  const [creatingTaskId, setCreatingTaskId] = useState<string | null>(null);

  // AI Summary banner
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [summarizing, setSummarizing] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  // Realtime presence
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [typingNames, setTypingNames] = useState<string[]>([]);

  // Toast feedback
  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesScrollRef = useRef<HTMLDivElement | null>(null);
  const aiMenuRef = useRef<HTMLDivElement | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const isTypingRef = useRef(false);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingActionRef = useRef<"idle" | "send" | "cancel">("idle");

  const showToast = useCallback((type: "success" | "error", text: string) => {
    setToast({ type, text });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 3200);
  }, []);

  const stopMediaTracks = useCallback(() => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  const abortRecording = useCallback(() => {
    recordingActionRef.current = "cancel";
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    } else {
      stopMediaTracks();
    }
    mediaRecorderRef.current = null;
    audioChunksRef.current = [];
    setIsRecording(false);
    setRecordingSeconds(0);
  }, [stopMediaTracks]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      recordingActionRef.current = "cancel";
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        mediaRecorderRef.current.stop();
      }
      stopMediaTracks();
    };
  }, [stopMediaTracks]);

  useEffect(() => {
    if (!aiMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (
        aiMenuRef.current &&
        !aiMenuRef.current.contains(event.target as Node)
      ) {
        setAiMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
    };
  }, [aiMenuOpen]);

  const refreshAllData = useCallback(async (uid: string) => {
    const [convs, projects] = await Promise.all([
      listMyConversations(uid),
      listUserProjects(uid),
    ]);
    const memberIds = convs.flatMap((c) => c.members.map((m) => m.user_id));
    const pMap = await getProfilesMap(memberIds);
    setConversations(convs);
    setUserProjects(projects);
    setProfilesMap(pMap);
  }, []);

  useEffect(() => {
    if (!userId) return;
    let active = true;

    Promise.all([listMyConversations(userId), listUserProjects(userId)])
      .then(async ([convs, projects]) => {
        if (!active) return;
        const memberIds = convs.flatMap((c) => c.members.map((m) => m.user_id));
        const pMap = await getProfilesMap(memberIds);
        if (!active) return;
        setConversations(convs);
        setUserProjects(projects);
        setProfilesMap(pMap);
      })
      .catch((err) => {
        if (!active) return;
        showToast(
          "error",
          err instanceof Error
            ? err.message
            : "Không thể tải danh sách trò chuyện."
        );
      })
      .finally(() => {
        if (active) setLoadingConvs(false);
      });

    return () => {
      active = false;
    };
  }, [showToast, userId]);

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === activeConvId) ?? null,
    [conversations, activeConvId]
  );

  const scrollToBottom = useCallback((smooth = false) => {
    requestAnimationFrame(() => {
      const el = messagesScrollRef.current;
      if (!el) return;
      el.scrollTo({
        top: el.scrollHeight,
        behavior: smooth ? "smooth" : "auto",
      });
    });
  }, []);

  const selectConversation = useCallback(
    (convId: string | null) => {
      abortRecording();
      setActiveConvId(convId);
      setAiMenuOpen(false);
      setMessages([]);
      setHasMore(false);
      setLoadingMsgs(Boolean(convId));
      setAiSummary(null);
      setSummaryOpen(false);
      setSummaryError(null);
      setOnlineUserIds(new Set());
      setTypingNames([]);
      setDraft("");
      isTypingRef.current = false;
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
    },
    [abortRecording]
  );

  // Load initial 30 messages + ONE Realtime channel (postgres_changes + presence) per active conversation
  useEffect(() => {
    if (!activeConvId || !userId) return;
    let active = true;

    listMessages(activeConvId, { limit: 30 })
      .then((res) => {
        if (!active) return;
        setMessages(res.messages);
        setHasMore(res.hasMore);
        scrollToBottom(false);
      })
      .catch((err) => {
        if (!active) return;
        showToast(
          "error",
          err instanceof Error ? err.message : "Không thể tải tin nhắn."
        );
      })
      .finally(() => {
        if (active) setLoadingMsgs(false);
      });

    const channel = supabase.channel(`messenger-conv-${activeConvId}`, {
      config: { presence: { key: userId } },
    });
    channelRef.current = channel;

    channel
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${activeConvId}`,
        },
        (payload) => {
          if (!active) return;
          const incoming = payload.new as ChatMessage;
          setMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            return [...prev, incoming];
          });
          setConversations((prev) => {
            const preview = incoming.content.trim()
              ? incoming.content.trim().slice(0, 90)
              : incoming.audio_url
                ? "🎤 Tin nhắn thoại"
                : incoming.image_url
                  ? "📷 Đã gửi một ảnh"
                  : "Tin nhắn mới";
            const updated = prev.map((c) =>
              c.id === activeConvId
                ? {
                    ...c,
                    last_message_text: preview,
                    last_message_at: incoming.created_at,
                  }
                : c
            );
            return updated.sort(
              (a, b) =>
                new Date(b.last_message_at).getTime() -
                new Date(a.last_message_at).getTime()
            );
          });
          scrollToBottom(true);
        }
      )
      .on("presence", { event: "sync" }, () => {
        if (!active) return;
        const state = channel.presenceState<PresencePayload>();
        const online = new Set<string>();
        const typing: string[] = [];

        for (const entries of Object.values(state)) {
          for (const entry of entries) {
            if (entry.userId) {
              online.add(entry.userId);
              if (entry.typing && entry.userId !== userId) {
                typing.push(entry.name?.trim() || "Ai đó");
              }
            }
          }
        }
        setOnlineUserIds(online);
        setTypingNames(Array.from(new Set(typing)));
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED" && active) {
          void channel.track({
            userId,
            name: myDisplayName,
            typing: false,
          });
        }
      });

    return () => {
      active = false;
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
      isTypingRef.current = false;
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [activeConvId, myDisplayName, scrollToBottom, showToast, userId]);

  const updateTypingPresence = useCallback(
    (typing: boolean) => {
      if (!userId || !channelRef.current) return;
      if (isTypingRef.current === typing) return;
      isTypingRef.current = typing;
      void channelRef.current.track({
        userId,
        name: myDisplayName,
        typing,
      });
    },
    [myDisplayName, userId]
  );

  const handleDraftChange = (value: string) => {
    setDraft(value);
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    if (!value.trim()) {
      updateTypingPresence(false);
      return;
    }
    updateTypingPresence(true);
    typingTimerRef.current = setTimeout(() => {
      updateTypingPresence(false);
    }, 2000);
  };

  const handleLoadOlder = async () => {
    if (!activeConvId || loadingOlder || !hasMore || messages.length === 0) {
      return;
    }
    const oldest = messages[0];
    const scrollEl = messagesScrollRef.current;
    const prevHeight = scrollEl?.scrollHeight ?? 0;

    setLoadingOlder(true);
    try {
      const res = await listMessages(activeConvId, {
        limit: 30,
        before: oldest.created_at,
      });
      setMessages((prev) => {
        const existing = new Set(prev.map((m) => m.id));
        const older = res.messages.filter((m) => !existing.has(m.id));
        return [...older, ...prev];
      });
      setHasMore(res.hasMore);
      requestAnimationFrame(() => {
        if (scrollEl) {
          scrollEl.scrollTop += scrollEl.scrollHeight - prevHeight;
        }
      });
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Không thể tải thêm tin cũ."
      );
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleSendText = async (e: FormEvent) => {
    e.preventDefault();
    if (!userId || !activeConvId || !draft.trim() || sending) return;

    playClick();
    const textToSend = draft.trim();
    setDraft("");
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    updateTypingPresence(false);

    setSending(true);
    try {
      const created = await sendMessage({
        conversationId: activeConvId,
        senderId: userId,
        senderName: myDisplayName,
        content: textToSend,
        vanishMinutes: vanishMode ? 24 * 60 : null,
      });
      setMessages((prev) =>
        prev.some((m) => m.id === created.id) ? prev : [...prev, created]
      );
      scrollToBottom(true);
    } catch (err) {
      setDraft(textToSend);
      showToast(
        "error",
        err instanceof Error ? err.message : "Gửi tin nhắn thất bại."
      );
    } finally {
      setSending(false);
    }
  };

  const handlePhotoSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !userId || !activeConvId) return;

    setUploadingPhoto(true);
    try {
      const imageUrl = await uploadCompressedMedia(userId, file, "chat");
      const created = await sendMessage({
        conversationId: activeConvId,
        senderId: userId,
        senderName: myDisplayName,
        imageUrl,
        vanishMinutes: vanishMode ? 24 * 60 : null,
      });
      setMessages((prev) =>
        prev.some((m) => m.id === created.id) ? prev : [...prev, created]
      );
      playSuccess();
      scrollToBottom(true);
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Không thể gửi ảnh."
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleStartRecording = async () => {
    if (!userId || !activeConvId || isRecording || uploadingVoice) return;
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      showToast("error", "Trình duyệt không hỗ trợ ghi âm thoại.");
      return;
    }

    const targetConvId = activeConvId;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ];
      const mimeType = preferredTypes.find((t) =>
        MediaRecorder.isTypeSupported(t)
      );
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      recordingActionRef.current = "idle";

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const action = recordingActionRef.current;
        const chunks = audioChunksRef.current;
        const resolvedMime = recorder.mimeType || mimeType || "audio/webm";
        stopMediaTracks();
        mediaRecorderRef.current = null;
        audioChunksRef.current = [];

        if (!mountedRef.current) return;
        setIsRecording(false);
        setRecordingSeconds(0);

        if (action !== "send") return;
        const blob = new Blob(chunks, { type: resolvedMime });
        if (blob.size === 0) {
          showToast("error", "Không thu được âm thanh.");
          return;
        }

        setUploadingVoice(true);
        void uploadVoiceNote(userId, blob)
          .then((audioUrl) =>
            sendMessage({
              conversationId: targetConvId,
              senderId: userId,
              senderName: myDisplayName,
              audioUrl,
              vanishMinutes: vanishMode ? 24 * 60 : null,
            })
          )
          .then((created) => {
            if (!mountedRef.current) return;
            setMessages((prev) =>
              prev.some((m) => m.id === created.id) ? prev : [...prev, created]
            );
            playSuccess();
            scrollToBottom(true);
          })
          .catch((err) => {
            if (!mountedRef.current) return;
            showToast(
              "error",
              err instanceof Error
                ? err.message
                : "Không thể gửi tin nhắn thoại."
            );
          })
          .finally(() => {
            if (mountedRef.current) setUploadingVoice(false);
          });
      };

      recorder.start(250);
      setIsRecording(true);
      setRecordingSeconds(0);

      let elapsed = 0;
      recordingTimerRef.current = setInterval(() => {
        elapsed += 1;
        setRecordingSeconds(elapsed);
        if (elapsed >= 60) {
          if (recordingTimerRef.current) {
            clearInterval(recordingTimerRef.current);
            recordingTimerRef.current = null;
          }
          if (
            mediaRecorderRef.current &&
            mediaRecorderRef.current.state !== "inactive"
          ) {
            recordingActionRef.current = "send";
            mediaRecorderRef.current.stop();
          }
        }
      }, 1000);
    } catch (err) {
      stopMediaTracks();
      showToast(
        "error",
        err instanceof Error
          ? err.message
          : "Không thể truy cập micro để ghi âm."
      );
    }
  };

  const handleSendVoice = () => {
    if (!mediaRecorderRef.current || mediaRecorderRef.current.state === "inactive") {
      return;
    }
    recordingActionRef.current = "send";
    mediaRecorderRef.current.stop();
  };

  const handleAssignTaskFromMessage = async (msg: ChatMessage) => {
    if (!activeConv?.linked_project_id || !msg.content.trim()) return;
    setCreatingTaskId(msg.id);
    try {
      const { error } = await supabase.from("tasks").insert({
        project_id: activeConv.linked_project_id,
        title: msg.content.slice(0, 120),
        description: "Tạo từ tin nhắn của " + msg.sender_name,
        status: "todo",
        priority: "medium",
      });
      if (error) throw new Error(error.message);
      playSuccess();
      showToast("success", "Đã giao việc vào dự án liên kết!");
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Không thể tạo công việc."
      );
    } finally {
      setCreatingTaskId(null);
    }
  };

  const handleAiSummary = async () => {
    if (!activeConv || summarizing) return;
    const textMessages = messages.filter((m) => m.content.trim().length > 0);
    if (textMessages.length === 0) {
      showToast("error", "Chưa có tin nhắn văn bản nào để tóm tắt.");
      return;
    }

    const convTitle = userId
      ? getConversationDisplay(activeConv, userId, profilesMap).title
      : activeConv.name;

    setSummarizing(true);
    setSummaryOpen(true);
    setSummaryError(null);
    try {
      const data = await postAiJson<{ summary: string }>(
        "/api/ai/chat-summary",
        {
          conversationName: convTitle,
          messages: textMessages.map((m) => ({
            sender_name: m.sender_name,
            content: m.content,
          })),
        }
      );
      setAiSummary(data.summary);
      playSuccess();
    } catch (err) {
      setSummaryError(
        err instanceof Error ? err.message : "Không thể tóm tắt đoạn chat."
      );
    } finally {
      setSummarizing(false);
    }
  };

  const toggleAction = (action: SidebarAction) => {
    setActionError(null);
    setSidebarAction((prev) => (prev === action ? null : action));
  };

  const handleStartDm = async (e: FormEvent) => {
    e.preventDefault();
    if (!userId || !dmEmail.trim() || actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const conv = await startDirectChatByEmail(dmEmail);
      await refreshAllData(userId);
      setDmEmail("");
      setSidebarAction(null);
      selectConversation(conv.id);
      playSuccess();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Không thể tạo chat 1-1."
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleCreateGroup = async (e: FormEvent) => {
    e.preventDefault();
    if (!userId || !groupName.trim() || actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const conv = await createGroupConversation({
        name: groupName,
        userId,
        userEmail: userEmail ?? "",
        linkedProjectId: groupProjectId || null,
      });
      await refreshAllData(userId);
      setGroupName("");
      setGroupProjectId("");
      setSidebarAction(null);
      selectConversation(conv.id);
      playSuccess();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Không thể tạo nhóm chat."
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleJoinByCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!userId || !joinCode.trim() || actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const conv = await joinGroupConversationByCode(joinCode);
      await refreshAllData(userId);
      setJoinCode("");
      setSidebarAction(null);
      selectConversation(conv.id);
      playSuccess();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Không thể tham gia nhóm."
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleConversationUpdated = useCallback(
    (updated?: Conversation) => {
      if (updated) {
        setConversations((prev) =>
          prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c))
        );
      }
      if (userId) {
        void refreshAllData(userId);
      }
    },
    [refreshAllData, userId]
  );

  const filteredConversations = useMemo(() => {
    if (!userId) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((conv) => {
      const info = getConversationDisplay(conv, userId, profilesMap);
      return (
        info.title.toLowerCase().includes(q) ||
        conv.last_message_text.toLowerCase().includes(q)
      );
    });
  }, [conversations, profilesMap, searchQuery, userId]);

  if (!userId) {
    return (
      <div className="mx-auto w-full max-w-full overflow-x-hidden px-0 pt-0 sm:max-w-7xl sm:px-6 sm:pt-2 lg:px-8">
        <div className="glass-surface flex h-[calc(100vh-8.5rem)] w-full items-center justify-center overflow-hidden rounded-none text-sm text-slate-500 sm:h-[calc(100vh-5.5rem)] sm:rounded-2xl">
          Đang tải phòng chat...
        </div>
      </div>
    );
  }

  const activeInfo = activeConv
    ? getConversationDisplay(activeConv, userId, profilesMap)
    : null;
  const activeIsOnline = activeConv
    ? activeConv.is_group
      ? Array.from(onlineUserIds).some((id) => id !== userId)
      : Boolean(activeInfo?.otherUserId && onlineUserIds.has(activeInfo.otherUserId))
    : false;

  return (
    <div className="mx-auto w-full max-w-full overflow-x-hidden px-0 pt-0 sm:max-w-7xl sm:px-6 sm:pt-2 lg:px-8">
      {/* Toast banner */}
      {toast ? (
        <div
          role="status"
          className={`fixed right-4 bottom-24 z-50 rounded-xl px-4 py-2.5 text-xs font-semibold shadow-lg backdrop-blur-md sm:bottom-6 ${
            toast.type === "success"
              ? "bg-emerald-600/95 text-white"
              : "bg-rose-600/95 text-white"
          }`}
        >
          {toast.text}
        </div>
      ) : null}

      <div className="glass-surface relative flex h-[calc(100vh-8.5rem)] w-full overflow-hidden rounded-none sm:h-[calc(100vh-5.5rem)] sm:rounded-2xl">
        {/* LEFT SIDEBAR: Conversations List */}
        <aside
          className={`${
            activeConv ? "hidden md:flex" : "flex"
          } w-full shrink-0 flex-col border-r border-slate-200/70 bg-white/40 md:w-80`}
        >
          <div className="space-y-2.5 border-b border-slate-200/70 p-3">
            <div className="flex items-center justify-between">
              <h1 className="text-base font-bold text-slate-900">Tin nhắn</h1>
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                {conversations.length}
              </span>
            </div>

            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm cuộc trò chuyện..."
              className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-3 py-1.5 text-sm text-slate-900 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
            />

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => toggleAction("dm")}
                className={`rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
                  sidebarAction === "dm"
                    ? "bg-indigo-600 text-white"
                    : "bg-white/75 text-slate-700 hover:bg-white"
                }`}
              >
                + 1-1
              </button>
              <button
                type="button"
                onClick={() => toggleAction("group")}
                className={`rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
                  sidebarAction === "group"
                    ? "bg-indigo-600 text-white"
                    : "bg-white/75 text-slate-700 hover:bg-white"
                }`}
              >
                + Nhóm
              </button>
              <button
                type="button"
                onClick={() => toggleAction("join")}
                className={`rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
                  sidebarAction === "join"
                    ? "bg-indigo-600 text-white"
                    : "bg-white/75 text-slate-700 hover:bg-white"
                }`}
              >
                Mã mời
              </button>
            </div>

            {/* Inline quick-action forms */}
            {sidebarAction === "dm" ? (
              <form
                onSubmit={handleStartDm}
                className="space-y-2 rounded-xl border border-indigo-200/80 bg-white/85 p-2.5 shadow-xs"
              >
                <input
                  type="email"
                  required
                  value={dmEmail}
                  onChange={(e) => setDmEmail(e.target.value)}
                  placeholder="Email bạn học..."
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400"
                />
                {actionError ? (
                  <p className="text-[11px] font-medium text-rose-600">
                    {actionError}
                  </p>
                ) : null}
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSidebarAction(null)}
                    className="rounded-lg px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={actionBusy}
                    className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {actionBusy ? "Đang mở..." : "Nhắn tin"}
                  </button>
                </div>
              </form>
            ) : null}

            {sidebarAction === "group" ? (
              <form
                onSubmit={handleCreateGroup}
                className="space-y-2 rounded-xl border border-indigo-200/80 bg-white/85 p-2.5 shadow-xs"
              >
                <input
                  type="text"
                  required
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Tên nhóm chat..."
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400"
                />
                <select
                  value={groupProjectId}
                  onChange={(e) => setGroupProjectId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400"
                >
                  <option value="">Không liên kết dự án</option>
                  {userProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      📁 {p.name}
                    </option>
                  ))}
                </select>
                {actionError ? (
                  <p className="text-[11px] font-medium text-rose-600">
                    {actionError}
                  </p>
                ) : null}
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSidebarAction(null)}
                    className="rounded-lg px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={actionBusy}
                    className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {actionBusy ? "Đang tạo..." : "Tạo nhóm"}
                  </button>
                </div>
              </form>
            ) : null}

            {sidebarAction === "join" ? (
              <form
                onSubmit={handleJoinByCode}
                className="space-y-2 rounded-xl border border-indigo-200/80 bg-white/85 p-2.5 shadow-xs"
              >
                <input
                  type="text"
                  required
                  maxLength={8}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="Nhập mã mời nhóm..."
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs uppercase outline-none focus:border-indigo-400"
                />
                {actionError ? (
                  <p className="text-[11px] font-medium text-rose-600">
                    {actionError}
                  </p>
                ) : null}
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSidebarAction(null)}
                    className="rounded-lg px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={actionBusy}
                    className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {actionBusy ? "Đang vào..." : "Tham gia"}
                  </button>
                </div>
              </form>
            ) : null}
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {loadingConvs ? (
              <div className="space-y-2 p-2">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-14 animate-pulse rounded-xl bg-white/50"
                  />
                ))}
              </div>
            ) : filteredConversations.length === 0 ? (
              <div className="px-4 py-10 text-center text-xs text-slate-500">
                Chưa có cuộc trò chuyện nào. Bấm{" "}
                <span className="font-semibold text-indigo-600">+ 1-1</span>{" "}
                hoặc{" "}
                <span className="font-semibold text-indigo-600">+ Nhóm</span> để
                bắt đầu.
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const info = getConversationDisplay(conv, userId, profilesMap);
                const isSelected = conv.id === activeConvId;
                const isOnline = conv.is_group
                  ? isSelected &&
                    Array.from(onlineUserIds).some((id) => id !== userId)
                  : Boolean(
                      info.otherUserId && onlineUserIds.has(info.otherUserId)
                    );

                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => selectConversation(conv.id)}
                    className={`flex w-full items-center gap-3 rounded-xl p-2.5 text-left transition ${
                      isSelected
                        ? "bg-indigo-600/15 ring-1 ring-indigo-500/40"
                        : "hover:bg-white/60"
                    }`}
                  >
                    <AvatarBadge
                      url={info.avatarUrl}
                      title={info.title}
                      online={isOnline}
                      isGroup={conv.is_group}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-slate-900">
                            {info.title}
                          </span>
                          {(conv.streak_days ?? 0) > 0 ? (
                            <span
                              title={`Chuỗi lửa ${conv.streak_days} ngày`}
                              className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700"
                            >
                              🔥 {conv.streak_days}
                            </span>
                          ) : null}
                        </div>
                        <span className="shrink-0 text-[11px] text-slate-500">
                          {formatChatTime(conv.last_message_at)}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-600">
                        {conv.last_message_text || "Chưa có tin nhắn"}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* CENTER PANE: Active Messenger Chat */}
        <section
          className={`${
            activeConv ? "flex" : "hidden md:flex"
          } min-w-0 flex-1 flex-col`}
        >
          {!activeConv || !activeInfo ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-500/15 text-3xl">
                💬
              </div>
              <h2 className="mt-4 text-lg font-bold text-slate-900">
                Kabanio Messenger
              </h2>
              <p className="mt-1 max-w-sm text-xs text-slate-500">
                Chọn một cuộc trò chuyện bên trái, nhắn 1-1 qua email hoặc tạo
                nhóm gắn với đồ án để giao việc trực tiếp từ tin nhắn.
              </p>
            </div>
          ) : (
            <>
              {/* Chat Header */}
              <header className="relative z-20 flex w-full min-w-0 items-center justify-between gap-2 border-b border-slate-200/70 bg-white/55 px-2.5 py-2.5 backdrop-blur-md sm:px-4">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <button
                    type="button"
                    aria-label="Quay lại danh sách"
                    onClick={() => selectConversation(null)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/80 text-sm font-bold text-slate-700 hover:bg-white md:hidden"
                  >
                    ←
                  </button>
                  <AvatarBadge
                    url={activeInfo.avatarUrl}
                    title={activeInfo.title}
                    online={activeIsOnline || onlineUserIds.has(userId)}
                    size="sm"
                    isGroup={activeConv.is_group}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <h2 className="truncate text-sm font-bold text-slate-900 sm:text-base">
                        {activeInfo.title}
                      </h2>
                      {(activeConv.streak_days ?? 0) > 0 ? (
                        <span
                          title={`Chuỗi lửa nhóm ${activeConv.streak_days} ngày`}
                          className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700"
                        >
                          🔥 {activeConv.streak_days}d
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate text-[11px] font-medium text-slate-500">
                      {typingNames.length > 0 ? (
                        <span className="text-indigo-600">
                          {activeConv.is_group
                            ? `${typingNames.join(", ")} đang nhập...`
                            : "Đang nhập..."}
                        </span>
                      ) : (
                        <span>
                          <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500 align-middle" />
                          Đang hoạt động
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <div ref={aiMenuRef} className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        playClick();
                        setAiMenuOpen((prev) => !prev);
                      }}
                      aria-expanded={aiMenuOpen}
                      aria-haspopup="menu"
                      className="rounded-full border border-indigo-200 bg-indigo-50/90 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                    >
                      ✨ AI
                    </button>
                    {aiMenuOpen ? (
                      <div
                        role="menu"
                        className="absolute right-0 mt-1.5 w-52 overflow-hidden rounded-2xl border border-slate-200/80 bg-white/95 p-1.5 shadow-xl backdrop-blur-xl"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          disabled={summarizing}
                          onClick={() => {
                            setAiMenuOpen(false);
                            void handleAiSummary();
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-indigo-700 transition hover:bg-indigo-50 disabled:opacity-50"
                        >
                          {summarizing
                            ? "⏳ Đang tóm tắt..."
                            : "✨ AI tóm tắt đoạn chat"}
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setAiMenuOpen(false);
                            playClick();
                            setMusicOpen(true);
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-pink-700 transition hover:bg-pink-50"
                        >
                          🎵 Tạo nhạc từ khung chat
                        </button>
                      </div>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    aria-label="Thông tin đoạn chat"
                    onClick={() => setShowInfo((prev) => !prev)}
                    className={`flex h-8 w-8 items-center justify-center rounded-full border text-sm transition ${
                      showInfo
                        ? "border-indigo-500 bg-indigo-600 text-white"
                        : "border-slate-200 bg-white/80 text-slate-700 hover:bg-white"
                    }`}
                  >
                    ℹ️
                  </button>
                </div>
              </header>

              {/* Collapsible AI Summary Banner */}
              {summaryOpen && (aiSummary || summaryError || summarizing) ? (
                <div className="border-b border-indigo-200/70 bg-indigo-50/85 px-4 py-2.5 text-xs backdrop-blur-md">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-indigo-800">
                        ✨ Tóm tắt cuộc trò chuyện (AI)
                      </p>
                      {summarizing ? (
                        <p className="mt-1 text-indigo-600">
                          Đang phân tích các tin nhắn gần nhất...
                        </p>
                      ) : summaryError ? (
                        <p className="mt-1 font-medium text-rose-600">
                          {summaryError}
                        </p>
                      ) : (
                        <p className="mt-1 whitespace-pre-line text-slate-700">
                          {aiSummary}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setSummaryOpen(false)}
                      className="shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold text-slate-500 hover:bg-white/70"
                    >
                      Thu gọn
                    </button>
                  </div>
                </div>
              ) : null}

              {/* Scrollable Message Area */}
              <div
                ref={messagesScrollRef}
                style={getWallpaperStyle(activeConv.wallpaper)}
                className="flex-1 space-y-2.5 overflow-y-auto p-3 sm:p-4"
              >
                {hasMore ? (
                  <div className="flex justify-center pb-1">
                    <button
                      type="button"
                      onClick={() => void handleLoadOlder()}
                      disabled={loadingOlder}
                      className="rounded-full border border-white/70 bg-white/80 px-3.5 py-1 text-xs font-semibold text-slate-700 shadow-xs backdrop-blur-md hover:bg-white disabled:opacity-50"
                    >
                      {loadingOlder ? "Đang tải..." : "Tải thêm 30 tin cũ"}
                    </button>
                  </div>
                ) : null}

                {loadingMsgs ? (
                  <div className="flex h-full items-center justify-center text-xs text-slate-500">
                    Đang tải tin nhắn...
                  </div>
                ) : messages.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-center text-xs text-slate-500">
                    <span className="rounded-xl bg-white/75 px-4 py-2 backdrop-blur-md">
                      Hãy gửi lời chào đầu tiên 👋
                    </span>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMine = msg.sender_id === userId;
                    const senderProfile = profilesMap[msg.sender_id];
                    const senderAvatar = senderProfile?.avatar_url || "";
                    const senderLabel =
                      msg.sender_name ||
                      getDisplayName(senderProfile) ||
                      "Thành viên";
                    const canAssign =
                      Boolean(activeConv.linked_project_id) &&
                      Boolean(msg.content.trim());

                    return (
                      <div
                        key={msg.id}
                        className={`group flex flex-col ${
                          isMine ? "items-end" : "items-start"
                        }`}
                      >
                        {!isMine && activeConv.is_group ? (
                          <span className="mb-0.5 ml-9 text-[11px] font-semibold text-slate-600 drop-shadow-xs">
                            {senderLabel}
                          </span>
                        ) : null}

                        <div
                          className={`flex max-w-[86%] items-end gap-1.5 sm:max-w-[70%] ${
                            isMine ? "flex-row-reverse" : "flex-row"
                          }`}
                        >
                          {!isMine ? (
                            senderAvatar ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={senderAvatar}
                                alt={senderLabel}
                                className="h-7 w-7 shrink-0 rounded-full object-cover ring-1 ring-white/70"
                              />
                            ) : (
                              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-sky-500 text-[10px] font-bold text-white ring-1 ring-white/70">
                                {senderLabel.charAt(0).toUpperCase()}
                              </div>
                            )
                          ) : null}

                          <div
                            className={`min-w-0 rounded-[20px] px-3.5 py-2 text-sm shadow-sm ${
                              isMine
                                ? "rounded-br-md bg-gradient-to-br from-indigo-600 to-violet-600 text-white"
                                : "rounded-bl-md border border-white/70 bg-white/85 text-slate-900 backdrop-blur-md dark:bg-slate-800/85 dark:text-slate-100"
                            }`}
                          >
                            {msg.image_url ? (
                              <>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={msg.image_url}
                                  alt="Ảnh tin nhắn"
                                  loading="lazy"
                                  className="mb-1.5 max-h-64 w-auto rounded-xl object-cover"
                                />
                              </>
                            ) : null}

                            {msg.audio_url ? (
                              <audio
                                controls
                                src={msg.audio_url}
                                className="mb-1 h-9 w-full max-w-[220px]"
                              />
                            ) : null}

                            {msg.content ? (
                              <p className="whitespace-pre-wrap break-words">
                                {msg.content}
                              </p>
                            ) : null}

                            <div
                              className={`mt-1 flex items-center gap-2 text-[10px] ${
                                isMine ? "text-indigo-100" : "text-slate-400"
                              }`}
                            >
                              <span>{formatChatTime(msg.created_at)}</span>
                              {msg.vanish_at ? (
                                <span
                                  className={`rounded-full px-1.5 py-0.5 font-semibold ${
                                    isMine
                                      ? "bg-amber-400/25 text-amber-100"
                                      : "bg-amber-100 text-amber-800"
                                  }`}
                                >
                                  ⏳ Tự hủy
                                </span>
                              ) : null}
                            </div>
                          </div>

                          {canAssign ? (
                            <button
                              type="button"
                              onClick={() => void handleAssignTaskFromMessage(msg)}
                              disabled={creatingTaskId === msg.id}
                              title="Chuyển tin nhắn thành công việc"
                              className="shrink-0 rounded-lg border border-white/70 bg-white/85 px-2 py-1 text-[11px] font-semibold text-indigo-700 opacity-100 shadow-xs backdrop-blur-md transition hover:bg-white sm:opacity-0 sm:group-hover:opacity-100"
                            >
                              {creatingTaskId === msg.id
                                ? "..."
                                : "📋 Giao việc"}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Bottom Composer */}
              <form
                onSubmit={handleSendText}
                className="flex w-full min-w-0 items-center gap-1.5 border-t border-slate-200/70 bg-white/60 px-2 py-2 backdrop-blur-md sm:px-3"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoSelected}
                  className="hidden"
                />

                {isRecording ? (
                  <>
                    <div className="flex min-w-0 flex-1 items-center rounded-full border border-rose-200 bg-rose-50/90 px-3 py-1.5 text-xs font-semibold text-rose-700">
                      <span className="truncate">
                        🔴 Đang ghi {formatRecordingTime(recordingSeconds)} / 01:00
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={abortRecording}
                      className="shrink-0 rounded-full border border-slate-200 bg-white/90 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-white"
                    >
                      Hủy
                    </button>

                    <button
                      type="button"
                      onClick={handleSendVoice}
                      disabled={uploadingVoice}
                      className="shrink-0 rounded-full bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:brightness-110 disabled:opacity-50"
                    >
                      {uploadingVoice ? "..." : "Gửi thoại"}
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingPhoto || uploadingVoice}
                      title="Gửi ảnh"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white/85 text-base transition hover:bg-white disabled:opacity-50"
                    >
                      {uploadingPhoto ? "⏳" : "📷"}
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleStartRecording()}
                      disabled={uploadingVoice || uploadingPhoto}
                      title="Ghi âm tin nhắn thoại (tối đa 60 giây)"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white/85 text-base transition hover:bg-white disabled:opacity-50"
                    >
                      {uploadingVoice ? "⏳" : "🎤"}
                    </button>

                    <button
                      type="button"
                      onClick={() => setVanishMode((prev) => !prev)}
                      title={
                        vanishMode
                          ? "Đang bật tự hủy sau 24h"
                          : "Bật chế độ tự hủy 24h"
                      }
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-base transition ${
                        vanishMode
                          ? "border-amber-400 bg-amber-100 text-amber-800 shadow-xs"
                          : "border-slate-200 bg-white/85 text-slate-600 hover:bg-white"
                      }`}
                    >
                      ⏳
                    </button>

                    <input
                      type="text"
                      value={draft}
                      onChange={(e) => handleDraftChange(e.target.value)}
                      onBlur={() => updateTypingPresence(false)}
                      placeholder={
                        vanishMode
                          ? "Tin nhắn tự hủy sau 24h..."
                          : "Nhập tin nhắn..."
                      }
                      className="min-w-0 flex-1 rounded-full border border-slate-200/80 bg-white/85 px-3.5 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
                    />

                    <button
                      type="submit"
                      disabled={sending || uploadingVoice || !draft.trim()}
                      className="shrink-0 rounded-full bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {sending ? "..." : "Gửi"}
                    </button>
                  </>
                )}
              </form>
            </>
          )}
        </section>

        {/* RIGHT PANE: ChatInfoPanel (Desktop xl:block or toggleable drawer) */}
        {showInfo && activeConv ? (
          <aside className="fixed inset-y-0 right-0 z-40 w-80 max-w-full border-l border-slate-200/70 bg-white/95 shadow-2xl backdrop-blur-xl xl:static xl:z-auto xl:block xl:shrink-0 xl:bg-white/45 xl:shadow-none">
            <ChatInfoPanel
              conversation={activeConv}
              userId={userId}
              profilesMap={profilesMap}
              userProjects={userProjects}
              onUpdated={handleConversationUpdated}
              onClose={() => setShowInfo(false)}
            />
          </aside>
        ) : null}
      </div>

      {musicOpen && activeConv && activeInfo ? (
        <ChatMusicModal
          conversationName={activeInfo.title}
          messages={messages.map((m) => ({
            sender_name: m.sender_name,
            content: m.content,
          }))}
          onClose={() => setMusicOpen(false)}
        />
      ) : null}
    </div>
  );
}
