"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "@/components/ThemeProvider";
import {
  listMessages,
  listMyConversations,
  sendMessage,
  type ConversationWithMembers,
} from "@/lib/chat";
import { getDisplayName, getProfilesMap } from "@/lib/profile";
import { playClick } from "@/lib/sounds";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import type { ChatMessage, UserProfile } from "@/types/database";

function getConversationDisplay(
  conv: ConversationWithMembers,
  currentUserId: string,
  profilesMap: Record<string, UserProfile>
): { title: string; avatarUrl: string } {
  if (conv.is_group) {
    return {
      title: conv.name || "Nhóm chat",
      avatarUrl: conv.avatar_url || "",
    };
  }
  const other =
    conv.members.find((m) => m.user_id !== currentUserId) ?? conv.members[0];
  const otherProfile = other ? profilesMap[other.user_id] : undefined;
  return {
    title: getDisplayName(otherProfile, other?.user_email),
    avatarUrl: otherProfile?.avatar_url || "",
  };
}

function BubbleAvatar({
  url,
  title,
  isGroup,
  size = "md",
}: {
  url: string;
  title: string;
  isGroup: boolean;
  size?: "sm" | "md";
}) {
  const dim = size === "sm" ? "h-8 w-8 text-xs" : "h-11 w-11 text-sm";
  const initial = title.trim().charAt(0).toUpperCase() || (isGroup ? "G" : "S");

  if (url) {
    return (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt={title}
          className={`${dim} shrink-0 rounded-full object-cover ring-2 ring-white/80`}
        />
      </>
    );
  }

  return (
    <span
      className={`${dim} flex shrink-0 items-center justify-center rounded-full font-bold text-white ring-2 ring-white/80 ${
        isGroup
          ? "bg-gradient-to-br from-fuchsia-500 to-indigo-600"
          : "bg-gradient-to-br from-indigo-500 to-sky-500"
      }`}
    >
      {initial}
    </span>
  );
}

function FloatingChatBubblesInner({ userId }: { userId: string }) {
  const { userEmail, profile } = useTheme();
  const myDisplayName = getDisplayName(profile, userEmail);

  const [conversations, setConversations] = useState<ConversationWithMembers[]>(
    []
  );
  const [profilesMap, setProfilesMap] = useState<Record<string, UserProfile>>(
    {}
  );
  const [collapsed, setCollapsed] = useState(false);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [msgError, setMsgError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    });
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;

    listMyConversations(userId)
      .then(async (convs) => {
        if (!active) return;
        const recent = convs.slice(0, 3);
        const memberIds = recent.flatMap((c) =>
          c.members.map((m) => m.user_id)
        );
        const pMap = await getProfilesMap(memberIds);
        if (!active) return;
        setConversations(recent);
        setProfilesMap(pMap);
      })
      .catch(() => {
        // Silent fail: floating bubbles are a non-blocking convenience widget
      });

    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!activeConvId || !isSupabaseConfigured) return;
    let active = true;

    listMessages(activeConvId, { limit: 15 })
      .then((res) => {
        if (!active) return;
        setMessages(res.messages);
        scrollToBottom();
      })
      .catch((err) => {
        if (!active) return;
        setMsgError(
          err instanceof Error ? err.message : "Không thể tải tin nhắn."
        );
      })
      .finally(() => {
        if (active) setLoadingMsgs(false);
      });

    const channel = supabase
      .channel(`floating-bubble-${activeConvId}`)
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
            return [...prev.slice(-14), incoming];
          });
          scrollToBottom();
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [activeConvId, scrollToBottom]);

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === activeConvId) ?? null,
    [activeConvId, conversations]
  );

  if (conversations.length === 0) {
    return null;
  }

  function handleSelectBubble(convId: string) {
    playClick();
    if (activeConvId === convId) {
      setActiveConvId(null);
      setMessages([]);
      setLoadingMsgs(false);
      setMsgError(null);
      return;
    }
    setActiveConvId(convId);
    setMessages([]);
    setLoadingMsgs(true);
    setMsgError(null);
    setDraft("");
  }

  function handleClosePopover() {
    playClick();
    setActiveConvId(null);
    setMessages([]);
    setLoadingMsgs(false);
    setMsgError(null);
  }

  function handleToggleCollapse() {
    playClick();
    setCollapsed((prev) => {
      const next = !prev;
      if (next) {
        setActiveConvId(null);
        setMessages([]);
        setLoadingMsgs(false);
        setMsgError(null);
      }
      return next;
    });
  }

  async function handleSend(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!activeConv || sending) return;
    const text = draft.trim();
    if (!text) return;

    playClick();
    setSending(true);
    setMsgError(null);
    try {
      const sent = await sendMessage({
        conversationId: activeConv.id,
        senderId: userId,
        senderName: myDisplayName,
        content: text,
      });
      setDraft("");
      setMessages((prev) => {
        if (prev.some((m) => m.id === sent.id)) return prev;
        return [...prev.slice(-14), sent];
      });
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConv.id
            ? {
                ...c,
                last_message_text: text.slice(0, 90),
                last_message_at: sent.created_at,
              }
            : c
        )
      );
      scrollToBottom();
    } catch (err) {
      setMsgError(
        err instanceof Error ? err.message : "Gửi tin nhắn thất bại."
      );
    } finally {
      setSending(false);
    }
  }

  const activeDisplay = activeConv
    ? getConversationDisplay(activeConv, userId, profilesMap)
    : null;

  return (
    <div className="fixed bottom-24 left-3 sm:bottom-6 sm:left-5 z-40 no-print flex flex-col items-start gap-2.5">
      {activeConv && activeDisplay && !collapsed ? (
        <section
          aria-label={`Chat nhanh với ${activeDisplay.title}`}
          className="glass-modal flex w-[calc(100vw-1.5rem)] max-w-xs flex-col overflow-hidden rounded-2xl border border-white/60 shadow-2xl sm:w-80"
        >
          <header className="flex items-center justify-between gap-2 border-b border-slate-200/70 px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <BubbleAvatar
                url={activeDisplay.avatarUrl}
                title={activeDisplay.title}
                isGroup={activeConv.is_group}
                size="sm"
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-slate-900">
                  {activeDisplay.title}
                </p>
                <p className="text-[10px] text-slate-500">
                  {activeConv.is_group ? "Nhóm chat" : "Nhắn nhanh"}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <Link
                href="/projects/chat"
                onClick={() => playClick()}
                className="rounded-lg bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-600 transition hover:bg-indigo-100"
              >
                Mở rộng ↗
              </Link>
              <button
                type="button"
                onClick={handleClosePopover}
                aria-label="Đóng khung chat"
                className="flex h-6 w-6 items-center justify-center rounded-lg text-xs font-semibold text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-800"
              >
                ✕
              </button>
            </div>
          </header>

          <div
            ref={scrollRef}
            className="flex h-64 flex-col gap-2 overflow-y-auto px-3 py-2.5"
          >
            {loadingMsgs ? (
              <p className="my-auto text-center text-xs text-slate-500">
                Đang tải tin nhắn...
              </p>
            ) : messages.length === 0 ? (
              <p className="my-auto text-center text-xs text-slate-500">
                Chưa có tin nhắn nào. Gửi lời chào nhé!
              </p>
            ) : (
              messages.map((msg) => {
                const isMine = msg.sender_id === userId;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      isMine ? "items-end" : "items-start"
                    }`}
                  >
                    {!isMine ? (
                      <span className="mb-0.5 px-1 text-[10px] font-medium text-slate-500">
                        {msg.sender_name || "Thành viên"}
                      </span>
                    ) : null}
                    <div
                      className={`max-w-[82%] rounded-2xl px-3 py-1.5 text-xs leading-relaxed break-words shadow-xs ${
                        isMine
                          ? "rounded-br-sm bg-indigo-600 text-white"
                          : "rounded-bl-sm bg-white/85 text-slate-800 ring-1 ring-slate-200/70"
                      }`}
                    >
                      {msg.content || (msg.image_url ? "📷 Đã gửi một ảnh" : "")}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {msgError ? (
            <p className="border-t border-rose-200 bg-rose-50 px-3 py-1 text-[11px] text-rose-600">
              {msgError}
            </p>
          ) : null}

          <form
            onSubmit={handleSend}
            className="flex items-center gap-1.5 border-t border-slate-200/70 p-2"
          >
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Nhắn nhanh..."
              maxLength={1000}
              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white/90 px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              className="shrink-0 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Gửi
            </button>
          </form>
        </section>
      ) : null}

      <div className="flex items-center gap-2">
        {!collapsed ? (
          <div className="flex items-center gap-2">
            {conversations.map((conv) => {
              const display = getConversationDisplay(conv, userId, profilesMap);
              const isActive = conv.id === activeConvId;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => handleSelectBubble(conv.id)}
                  title={display.title}
                  aria-label={`Mở chat với ${display.title}`}
                  aria-pressed={isActive}
                  className={`group relative rounded-full shadow-lg transition hover:scale-105 ${
                    isActive
                      ? "scale-105 ring-2 ring-indigo-500 ring-offset-2"
                      : ""
                  }`}
                >
                  <BubbleAvatar
                    url={display.avatarUrl}
                    title={display.title}
                    isGroup={conv.is_group}
                  />
                </button>
              );
            })}
          </div>
        ) : null}

        <button
          type="button"
          onClick={handleToggleCollapse}
          title={collapsed ? "Hiện bong bóng chat" : "Thu gọn bong bóng chat"}
          aria-label={
            collapsed ? "Hiện bong bóng chat" : "Thu gọn bong bóng chat"
          }
          className="glass-surface flex h-8 w-8 items-center justify-center rounded-full text-sm shadow-md transition hover:scale-105"
        >
          🫧
        </button>
      </div>
    </div>
  );
}

export function FloatingChatBubbles() {
  const pathname = usePathname();
  const { userId } = useTheme();

  if (!userId || pathname?.startsWith("/projects/chat")) {
    return null;
  }

  return <FloatingChatBubblesInner key={userId} userId={userId} />;
}

export default FloatingChatBubbles;
