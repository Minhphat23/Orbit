import type React from "react";
import { discoverUsers, inviteUserToConversation } from "@/lib/friends";
import { supabase } from "@/lib/supabase";
import type {
  BlockedUser,
  ChatPoll,
  ChatPollVote,
  ChatReminder,
  Conversation,
  ConversationMember,
  ConversationWithDetails,
  Message,
  MessageLocation,
  MessageReaction,
  ScheduledMessage,
  UserNote,
} from "@/types/orbit";

export interface ChatThemePreset {
  id: string;
  label: string;
  css: string;
}

export const ORBIT_CHAT_THEMES: ChatThemePreset[] = [
  { id: "default", label: "Sứ trắng mặc định", css: "" },
  {
    id: "delft-mist",
    label: "Men xanh Delft nhẹ",
    css: "linear-gradient(180deg, rgba(10,73,181,0.05) 0%, rgba(239,244,249,0.55) 100%)",
  },
  {
    id: "cobalt-horizon",
    label: "Chân trời Cobalt",
    css: "linear-gradient(135deg, rgba(10,73,181,0.09) 0%, rgba(92,124,153,0.08) 100%)",
  },
  {
    id: "glacier-silk",
    label: "Lụa băng tinh khiết",
    css: "radial-gradient(circle at top right, rgba(43,108,230,0.08), transparent 60%)",
  },
  {
    id: "midnight-porcelain",
    label: "Đêm sứ sâu",
    css: "linear-gradient(180deg, rgba(11,19,32,0.92) 0%, rgba(18,29,48,0.96) 100%)",
  },
];

export const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;

function extractConversationId(data: unknown): string {
  if (typeof data === "string" && data) return data;
  if (data && typeof data === "object" && "id" in data) {
    const id = (data as { id?: unknown }).id;
    if (typeof id === "string" && id) return id;
  }
  if (Array.isArray(data) && data.length > 0) {
    return extractConversationId(data[0]);
  }
  throw new Error("Không nhận được mã cuộc trò chuyện.");
}

export function getChatBackgroundStyle(
  wallpaper?: string | null
): React.CSSProperties {
  if (!wallpaper || wallpaper === "default" || wallpaper === "porcelain") {
    return {};
  }
  if (wallpaper.startsWith("http://") || wallpaper.startsWith("https://")) {
    return {
      backgroundImage: `url(${wallpaper})`,
      backgroundSize: "cover",
      backgroundPosition: "center",
    };
  }
  const preset = ORBIT_CHAT_THEMES.find((t) => t.id === wallpaper);
  if (preset && preset.css) {
    return { backgroundImage: preset.css };
  }
  return {};
}

export function normalizeMessageRow(
  raw: Message,
  reactions?: MessageReaction[]
): Message {
  return {
    ...raw,
    content: raw.content ?? "",
    image_url: raw.image_url ?? "",
    audio_url: raw.audio_url ?? "",
    file_url: raw.file_url ?? "",
    file_name: raw.file_name ?? "",
    file_size: raw.file_size ?? 0,
    attachments: Array.isArray(raw.attachments) ? raw.attachments : [],
    location: raw.location ?? null,
    sender_name: raw.sender_name ?? "",
    is_unsent: Boolean(raw.is_unsent),
    edited_at: raw.edited_at ?? null,
    view_once: Boolean(raw.view_once),
    viewed_by: Array.isArray(raw.viewed_by) ? raw.viewed_by.map(String) : [],
    reactions: reactions ?? raw.reactions ?? [],
  };
}

export async function listMyConversations(
  userId: string
): Promise<ConversationWithDetails[]> {
  const { data: myMemberships, error: memErr } = await supabase
    .from("conversation_members")
    .select("conversation_id")
    .eq("user_id", userId);

  if (memErr) throw new Error(memErr.message);
  const convIds = (myMemberships ?? []).map((m) => m.conversation_id as string);
  if (convIds.length === 0) return [];

  const [
    { data: convs, error: convErr },
    { data: allMembers, error: allMemErr },
  ] = await Promise.all([
    supabase
      .from("conversations")
      .select("*")
      .in("id", convIds)
      .order("last_message_at", { ascending: false }),
    supabase
      .from("conversation_members")
      .select("*")
      .in("conversation_id", convIds),
  ]);

  if (convErr) throw new Error(convErr.message);
  if (allMemErr) throw new Error(allMemErr.message);

  const memberIds = Array.from(
    new Set((allMembers ?? []).map((m) => m.user_id as string))
  );
  const { data: profiles } = memberIds.length
    ? await supabase
        .from("profiles")
        .select("*")
        .in("user_id", memberIds)
    : { data: [] };

  const profileMap = new Map<
    string,
    {
      username: string;
      avatar_url: string;
      show_online: boolean;
      last_seen_at: string | null;
    }
  >();
  for (const p of profiles ?? []) {
    profileMap.set(p.user_id as string, {
      username: (p.username as string) || "",
      avatar_url: (p.avatar_url as string) || "",
      show_online: p.show_online === false ? false : true,
      last_seen_at: (p.last_seen_at as string | null) ?? null,
    });
  }

  const membersByConv = new Map<string, ConversationMember[]>();
  for (const raw of allMembers ?? []) {
    const cid = raw.conversation_id as string;
    const uid = raw.user_id as string;
    const prof = profileMap.get(uid);
    const list = membersByConv.get(cid) ?? [];
    list.push({
      conversation_id: cid,
      user_id: uid,
      user_email: (raw.user_email as string) || "",
      role: (raw.role as "admin" | "member") ?? "member",
      joined_at: raw.joined_at as string,
      last_read_at: (raw.last_read_at as string | null) ?? null,
      nickname: (raw.nickname as string) || "",
      is_muted: Boolean(raw.is_muted),
      is_pinned: Boolean(raw.is_pinned),
      is_archived: Boolean(raw.is_archived),
      is_hidden: Boolean(raw.is_hidden),
      manual_unread: Boolean(raw.manual_unread),
      show_online: prof?.show_online ?? true,
      last_seen_at: prof?.last_seen_at ?? null,
      username: prof?.username || "",
      avatar_url: prof?.avatar_url || "",
    });
    membersByConv.set(cid, list);
  }

  return ((convs ?? []) as Conversation[]).map((c) => ({
    ...c,
    members: membersByConv.get(c.id) ?? [],
  }));
}

export async function fetchMessages(
  conversationId: string,
  options?: { limit?: number; before?: string }
): Promise<Message[]> {
  const limit = options?.limit ?? 35;
  let query = supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (options?.before) {
    query = query.lt("created_at", options.before);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const msgs = ((data ?? []) as Message[]).reverse();
  if (msgs.length === 0) return [];

  const reactMap = new Map<string, MessageReaction[]>();
  try {
    const msgIds = msgs.map((m) => m.id);
    const { data: reactions, error: reactErr } = await supabase
      .from("message_reactions")
      .select("id, message_id, user_id, emoji, created_at")
      .in("message_id", msgIds);

    if (!reactErr && reactions) {
      for (const r of reactions as MessageReaction[]) {
        const list = reactMap.get(r.message_id) ?? [];
        list.push(r);
        reactMap.set(r.message_id, list);
      }
    }
  } catch {
    // ignore optional table absence
  }

  return msgs.map((m) => normalizeMessageRow(m, reactMap.get(m.id) ?? []));
}

export async function sendMessage(params: {
  conversationId: string;
  senderId: string;
  senderName?: string;
  content?: string | null;
  imageUrl?: string | null;
  audioUrl?: string | null;
  fileUrl?: string | null;
  fileName?: string | null;
  fileSize?: number | null;
  attachments?: string[];
  location?: MessageLocation | null;
  replyToId?: string | null;
  viewOnce?: boolean;
}): Promise<Message> {
  const corePayload: Record<string, unknown> = {
    conversation_id: params.conversationId,
    sender_id: params.senderId,
    sender_name: params.senderName?.trim() || "",
    content: params.content?.trim() || "",
    image_url:
      params.imageUrl?.trim() ||
      (params.attachments && params.attachments.length === 1
        ? params.attachments[0]
        : ""),
    audio_url: params.audioUrl?.trim() || "",
  };

  const extendedPayload: Record<string, unknown> = { ...corePayload };
  if (params.replyToId) extendedPayload.reply_to_id = params.replyToId;
  if (params.fileUrl) {
    extendedPayload.file_url = params.fileUrl;
    extendedPayload.file_name = params.fileName || "Tệp đính kèm";
    extendedPayload.file_size = params.fileSize || 0;
  }
  if (params.attachments && params.attachments.length > 0) {
    extendedPayload.attachments = params.attachments;
  }
  if (params.location) {
    extendedPayload.location = params.location;
  }
  if (params.viewOnce) {
    extendedPayload.view_once = true;
    extendedPayload.viewed_by = [];
  }

  let res = await supabase
    .from("messages")
    .insert(extendedPayload)
    .select("*")
    .single();

  // Graceful fallback if v2 columns haven't been migrated yet
  if (res.error && res.error.message.includes("column")) {
    const fallbackContent =
      (corePayload.content as string) ||
      (params.location
        ? `📍 Vị trí: https://maps.google.com/?q=${params.location.lat},${params.location.lng}`
        : params.fileUrl
          ? `📎 ${params.fileName || "Tệp"}: ${params.fileUrl}`
          : "");
    res = await supabase
      .from("messages")
      .insert({ ...corePayload, content: fallbackContent })
      .select("*")
      .single();
  }

  if (res.error || !res.data) {
    throw new Error(
      `Gửi tin nhắn thất bại: ${res.error?.message || "Lỗi không xác định"}`
    );
  }

  return normalizeMessageRow(res.data as Message, []);
}

export async function editMessage(
  messageId: string,
  newContent: string
): Promise<Message> {
  const { data, error } = await supabase
    .from("messages")
    .update({
      content: newContent.trim(),
      edited_at: new Date().toISOString(),
    })
    .eq("id", messageId)
    .select("*")
    .single();

  if (error) {
    throw new Error(
      "Không thể sửa tin nhắn (hãy chạy orbit_v2.sql trên Supabase)."
    );
  }
  return normalizeMessageRow(data as Message);
}

export async function unsendMessage(messageId: string): Promise<Message> {
  const { data, error } = await supabase
    .from("messages")
    .update({
      is_unsent: true,
      content: "",
      image_url: "",
      audio_url: "",
      file_url: "",
      file_name: "",
      attachments: [],
      location: null,
    })
    .eq("id", messageId)
    .select("*")
    .single();

  if (error) {
    throw new Error(
      "Không thể thu hồi tin nhắn (hãy chạy orbit_v2.sql trên Supabase)."
    );
  }
  return normalizeMessageRow(data as Message);
}

export async function pinMessage(
  conversationId: string,
  messageId: string | null
): Promise<void> {
  const { error } = await supabase
    .from("conversations")
    .update({ pinned_message_id: messageId })
    .eq("id", conversationId);

  if (error) {
    throw new Error("Hãy chạy orbit_v2.sql trên Supabase để ghim tin nhắn.");
  }
}

export async function markViewOnceOpened(
  messageId: string
): Promise<string[]> {
  const { data, error } = await supabase.rpc("mark_view_once_opened", {
    p_message_id: messageId,
  });
  if (error) {
    throw new Error("Hãy chạy orbit_v6.sql trên Supabase để mở ảnh xem 1 lần.");
  }
  return Array.isArray(data) ? data.map(String) : [];
}

const PINNED_STORAGE_KEY = "orbit_pinned_convs";
const ARCHIVED_STORAGE_KEY = "orbit_archived_convs";
const HIDDEN_STORAGE_KEY = "orbit_hidden_convs";
const MANUAL_UNREAD_KEY = "orbit_manual_unread_convs";
const LOCAL_READ_STORAGE_KEY = "orbit_local_read_at";
export const UNREAD_UPDATED_EVENT = "orbit_unread_updated";

function readIdSet(key: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function writeIdSet(key: string, id: string, add: boolean): void {
  if (typeof window === "undefined") return;
  try {
    const set = readIdSet(key);
    if (add) set.add(id);
    else set.delete(id);
    localStorage.setItem(key, JSON.stringify(Array.from(set)));
  } catch {
    // ignore storage errors
  }
}

export function getLocalPinnedIds(): Set<string> {
  return readIdSet(PINNED_STORAGE_KEY);
}

export function setLocalPinnedId(convId: string, pinned: boolean): void {
  writeIdSet(PINNED_STORAGE_KEY, convId, pinned);
}

export function isConversationArchived(
  conv: ConversationWithDetails,
  userId: string
): boolean {
  const mem = conv.members.find((m) => m.user_id === userId);
  return Boolean(mem?.is_archived) || readIdSet(ARCHIVED_STORAGE_KEY).has(conv.id);
}

export function isConversationHidden(
  conv: ConversationWithDetails,
  userId: string
): boolean {
  const mem = conv.members.find((m) => m.user_id === userId);
  return Boolean(mem?.is_hidden) || readIdSet(HIDDEN_STORAGE_KEY).has(conv.id);
}

export function isConversationManuallyUnread(
  conv: ConversationWithDetails,
  userId: string
): boolean {
  const mem = conv.members.find((m) => m.user_id === userId);
  return Boolean(mem?.manual_unread) || readIdSet(MANUAL_UNREAD_KEY).has(conv.id);
}

export function isMyCloudConversation(
  conv: ConversationWithDetails,
  userId: string
): boolean {
  return (
    !conv.is_group &&
    conv.name === "Cloud của tôi" &&
    conv.members.length === 1 &&
    conv.members[0]?.user_id === userId
  );
}

export function getLocalReadMap(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(LOCAL_READ_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function setLocalReadNow(convId: string): void {
  if (typeof window === "undefined") return;
  try {
    const map = getLocalReadMap();
    map[convId] = new Date().toISOString();
    localStorage.setItem(LOCAL_READ_STORAGE_KEY, JSON.stringify(map));
    window.dispatchEvent(new CustomEvent(UNREAD_UPDATED_EVENT));
  } catch {
    // ignore
  }
}

export function isConversationPinned(
  conv: ConversationWithDetails,
  userId: string
): boolean {
  const mem = conv.members.find((m) => m.user_id === userId);
  if (mem?.is_pinned) return true;
  return getLocalPinnedIds().has(conv.id);
}

export function isConversationUnread(
  conv: ConversationWithDetails,
  userId: string
): boolean {
  if (isConversationManuallyUnread(conv, userId)) return true;
  if (!conv.last_message_text?.trim() || !conv.last_message_at) return false;
  const msgTime = new Date(conv.last_message_at).getTime();
  if (Number.isNaN(msgTime)) return false;

  const mem = conv.members.find((m) => m.user_id === userId);
  const serverRead = mem?.last_read_at ? new Date(mem.last_read_at).getTime() : 0;
  const localReadStr = getLocalReadMap()[conv.id];
  const localRead = localReadStr ? new Date(localReadStr).getTime() : 0;
  const lastRead = Math.max(serverRead || 0, localRead || 0);

  return msgTime > lastRead + 1500;
}

export async function toggleConversationPin(
  conversationId: string,
  userId: string,
  pinned: boolean
): Promise<void> {
  setLocalPinnedId(conversationId, pinned);
  await supabase
    .from("conversation_members")
    .update({ is_pinned: pinned })
    .eq("conversation_id", conversationId)
    .eq("user_id", userId);
}

export async function toggleArchiveConversation(
  conversationId: string,
  userId: string,
  archived: boolean
): Promise<void> {
  writeIdSet(ARCHIVED_STORAGE_KEY, conversationId, archived);
  await supabase
    .from("conversation_members")
    .update({ is_archived: archived })
    .eq("conversation_id", conversationId)
    .eq("user_id", userId);
}

export async function toggleHideConversation(
  conversationId: string,
  userId: string,
  hidden: boolean
): Promise<void> {
  writeIdSet(HIDDEN_STORAGE_KEY, conversationId, hidden);
  await supabase
    .from("conversation_members")
    .update({ is_hidden: hidden })
    .eq("conversation_id", conversationId)
    .eq("user_id", userId);
}

export async function toggleManualUnread(
  conversationId: string,
  userId: string,
  unread: boolean
): Promise<void> {
  writeIdSet(MANUAL_UNREAD_KEY, conversationId, unread);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(UNREAD_UPDATED_EVENT));
  }
  await supabase
    .from("conversation_members")
    .update({ manual_unread: unread })
    .eq("conversation_id", conversationId)
    .eq("user_id", userId);
}

export async function markConversationRead(
  conversationId: string,
  userId: string
): Promise<void> {
  writeIdSet(MANUAL_UNREAD_KEY, conversationId, false);
  setLocalReadNow(conversationId);
  await supabase
    .from("conversation_members")
    .update({ last_read_at: new Date().toISOString(), manual_unread: false })
    .eq("conversation_id", conversationId)
    .eq("user_id", userId);
}

// Cloud của tôi (Self-chat synced across devices)
export async function getOrCreateMyCloud(
  userId: string,
  userEmail?: string | null
): Promise<string> {
  const rpcRes = await supabase.rpc("get_or_create_my_cloud");
  if (!rpcRes.error && rpcRes.data) {
    return extractConversationId(rpcRes.data);
  }
  // Fallback: create directly via tables if orbit_v4.sql hasn't been run yet
  const existing = await listMyConversations(userId);
  const found = existing.find((c) => isMyCloudConversation(c, userId));
  if (found) return found.id;

  const { data: conv, error: convErr } = await supabase
    .from("conversations")
    .insert({
      name: "Cloud của tôi",
      is_group: false,
      avatar_url: "",
      wallpaper: "delft-mist",
      created_by: userId,
    })
    .select("id")
    .single();
  if (convErr || !conv) {
    throw new Error(convErr?.message || "Không thể tạo Cloud của tôi.");
  }
  await supabase.from("conversation_members").insert({
    conversation_id: conv.id,
    user_id: userId,
    user_email: userEmail || "",
    role: "admin",
  });
  setLocalPinnedId(conv.id as string, true);
  return conv.id as string;
}

// Blocked users
export async function listBlockedUsers(userId: string): Promise<BlockedUser[]> {
  const { data, error } = await supabase
    .from("blocked_users")
    .select("*")
    .eq("blocker_id", userId);
  if (error) return [];
  return (data ?? []) as BlockedUser[];
}

export async function blockUser(
  blockerId: string,
  blockedId: string
): Promise<void> {
  const { error } = await supabase
    .from("blocked_users")
    .upsert({ blocker_id: blockerId, blocked_id: blockedId });
  if (error) {
    throw new Error("Hãy chạy orbit_v4.sql trên Supabase để chặn người dùng.");
  }
}

export async function unblockUser(
  blockerId: string,
  blockedId: string
): Promise<void> {
  await supabase
    .from("blocked_users")
    .delete()
    .eq("blocker_id", blockerId)
    .eq("blocked_id", blockedId);
}

// Reminders (Zalo-style)
export async function listReminders(
  conversationId: string
): Promise<ChatReminder[]> {
  const { data, error } = await supabase
    .from("chat_reminders")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("remind_at", { ascending: true })
    .limit(10);
  if (error) return [];
  return (data ?? []) as ChatReminder[];
}

export async function createReminder(
  conversationId: string,
  createdBy: string,
  title: string,
  remindAtIso: string
): Promise<ChatReminder> {
  const { data, error } = await supabase
    .from("chat_reminders")
    .insert({
      conversation_id: conversationId,
      created_by: createdBy,
      title: title.trim(),
      remind_at: remindAtIso,
    })
    .select("*")
    .single();
  if (error || !data) {
    throw new Error("Hãy chạy orbit_v4.sql trên Supabase để tạo nhắc hẹn.");
  }
  return data as ChatReminder;
}

export async function deleteReminder(reminderId: string): Promise<void> {
  await supabase.from("chat_reminders").delete().eq("id", reminderId);
}

// Scheduled Messages (Zulip / Telegram style)
export async function listScheduledMessages(
  conversationId: string,
  senderId: string
): Promise<ScheduledMessage[]> {
  const { data, error } = await supabase
    .from("scheduled_messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .eq("sender_id", senderId)
    .eq("sent", false)
    .order("send_at", { ascending: true });
  if (error) return [];
  return (data ?? []) as ScheduledMessage[];
}

export async function createScheduledMessage(params: {
  conversationId: string;
  senderId: string;
  senderName: string;
  content: string;
  sendAtIso: string;
}): Promise<ScheduledMessage> {
  const { data, error } = await supabase
    .from("scheduled_messages")
    .insert({
      conversation_id: params.conversationId,
      sender_id: params.senderId,
      sender_name: params.senderName,
      content: params.content.trim(),
      send_at: params.sendAtIso,
      sent: false,
    })
    .select("*")
    .single();
  if (error || !data) {
    throw new Error("Hãy chạy orbit_v4.sql trên Supabase để hẹn giờ gửi tin.");
  }
  return data as ScheduledMessage;
}

export async function cancelScheduledMessage(id: string): Promise<void> {
  await supabase.from("scheduled_messages").delete().eq("id", id);
}

export async function flushDueScheduledMessages(
  userId: string
): Promise<Message[]> {
  const { data, error } = await supabase
    .from("scheduled_messages")
    .select("*")
    .eq("sender_id", userId)
    .eq("sent", false)
    .lte("send_at", new Date().toISOString())
    .limit(10);

  if (error || !data || data.length === 0) return [];
  const sentMessages: Message[] = [];
  for (const row of data as ScheduledMessage[]) {
    try {
      const sent = await sendMessage({
        conversationId: row.conversation_id,
        senderId: row.sender_id,
        senderName: row.sender_name,
        content: row.content,
      });
      await supabase
        .from("scheduled_messages")
        .update({ sent: true })
        .eq("id", row.id);
      sentMessages.push(sent);
    } catch {
      // retry next tick
    }
  }
  return sentMessages;
}

export async function updateMemberNickname(
  conversationId: string,
  targetUserId: string,
  nickname: string
): Promise<void> {
  const { error } = await supabase
    .from("conversation_members")
    .update({ nickname: nickname.trim() })
    .eq("conversation_id", conversationId)
    .eq("user_id", targetUserId);
  if (error) {
    throw new Error("Hãy chạy orbit_v2.sql trên Supabase để đặt biệt danh.");
  }
}

export async function toggleConversationMute(
  conversationId: string,
  userId: string,
  muted: boolean
): Promise<void> {
  const { error } = await supabase
    .from("conversation_members")
    .update({ is_muted: muted })
    .eq("conversation_id", conversationId)
    .eq("user_id", userId);
  if (error) {
    throw new Error("Hãy chạy orbit_v2.sql trên Supabase để tắt thông báo.");
  }
}

export async function searchMessagesInConversation(
  conversationId: string,
  query: string
): Promise<Message[]> {
  const q = query.trim();
  if (!q) return [];
  const { data, error } = await supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .ilike("content", `%${q}%`)
    .order("created_at", { ascending: false })
    .limit(25);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Message[]).map((m) => normalizeMessageRow(m));
}

export async function listConversationMediaAndFiles(
  conversationId: string
): Promise<{ images: string[]; files: Message[] }> {
  const { data, error } = await supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(120);

  if (error) throw new Error(error.message);
  const images: string[] = [];
  const files: Message[] = [];

  for (const raw of (data ?? []) as Message[]) {
    if (raw.is_unsent) continue;
    const msg = normalizeMessageRow(raw);
    if (msg.attachments && msg.attachments.length > 0) {
      for (const u of msg.attachments) {
        if (u && !images.includes(u)) images.push(u);
      }
    } else if (msg.image_url && !images.includes(msg.image_url)) {
      images.push(msg.image_url);
    }
    if (msg.file_url) {
      files.push(msg);
    }
  }
  return { images, files };
}

export async function toggleReaction(
  messageId: string,
  userId: string,
  emoji: string,
  existing?: MessageReaction[]
): Promise<boolean> {
  const mine = (existing ?? []).find(
    (r) => r.user_id === userId && r.emoji === emoji
  );
  if (mine) {
    const { error } = await supabase
      .from("message_reactions")
      .delete()
      .eq("id", mine.id);
    if (error) {
      throw new Error("Hãy chạy orbit_v2.sql trên Supabase để bật thả cảm xúc.");
    }
    return false;
  } else {
    const { error } = await supabase
      .from("message_reactions")
      .insert({ message_id: messageId, user_id: userId, emoji });
    if (error) {
      throw new Error("Hãy chạy orbit_v2.sql trên Supabase để bật thả cảm xúc.");
    }
    return true;
  }
}

// Polls
export async function listPolls(conversationId: string): Promise<ChatPoll[]> {
  const { data: polls, error } = await supabase
    .from("chat_polls")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(10);

  if (error || !polls || polls.length === 0) return [];
  const ids = polls.map((p) => p.id as string);
  const { data: votes } = await supabase
    .from("chat_poll_votes")
    .select("*")
    .in("poll_id", ids);

  const voteMap = new Map<string, ChatPollVote[]>();
  for (const v of (votes ?? []) as ChatPollVote[]) {
    const list = voteMap.get(v.poll_id) ?? [];
    list.push(v);
    voteMap.set(v.poll_id, list);
  }

  return polls.map((p) => ({
    id: p.id as string,
    conversation_id: p.conversation_id as string,
    created_by: p.created_by as string,
    question: p.question as string,
    options: Array.isArray(p.options) ? (p.options as string[]) : [],
    created_at: p.created_at as string,
    votes: voteMap.get(p.id as string) ?? [],
  }));
}

export async function createPoll(
  conversationId: string,
  createdBy: string,
  question: string,
  options: string[]
): Promise<ChatPoll> {
  const cleanOpts = options.map((o) => o.trim()).filter(Boolean).slice(0, 6);
  if (!question.trim() || cleanOpts.length < 2) {
    throw new Error("Cần nhập câu hỏi và ít nhất 2 lựa chọn.");
  }
  const { data, error } = await supabase
    .from("chat_polls")
    .insert({
      conversation_id: conversationId,
      created_by: createdBy,
      question: question.trim(),
      options: cleanOpts,
    })
    .select("*")
    .single();
  if (error || !data) {
    throw new Error("Hãy chạy orbit_v2.sql trên Supabase để tạo bình chọn.");
  }
  return {
    ...(data as Omit<ChatPoll, "votes">),
    options: cleanOpts,
    votes: [],
  };
}

export async function votePoll(
  pollId: string,
  userId: string,
  optionIndex: number
): Promise<void> {
  const { error } = await supabase.from("chat_poll_votes").upsert(
    {
      poll_id: pollId,
      user_id: userId,
      option_index: optionIndex,
    },
    { onConflict: "poll_id,user_id" }
  );
  if (error) throw new Error(error.message);
}

// 24h Orbit Notes
export async function listActiveNotes(): Promise<UserNote[]> {
  const { data, error } = await supabase
    .from("user_notes")
    .select("*")
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(30);

  if (error || !data || data.length === 0) return [];
  const uids = data.map((n) => n.user_id as string);
  const { data: profiles } = await supabase
    .from("profiles")
    .select("user_id, username, avatar_url")
    .in("user_id", uids);

  const profMap = new Map<string, { username: string; avatar_url: string }>();
  for (const p of profiles ?? []) {
    profMap.set(p.user_id as string, {
      username: (p.username as string) || "",
      avatar_url: (p.avatar_url as string) || "",
    });
  }

  return data.map((n) => {
    const p = profMap.get(n.user_id as string);
    return {
      user_id: n.user_id as string,
      content: (n.content as string) || "",
      created_at: n.created_at as string,
      expires_at: n.expires_at as string,
      username: p?.username || "Bạn bè",
      avatar_url: p?.avatar_url || "",
    };
  });
}

export async function saveMyNote(
  userId: string,
  content: string
): Promise<void> {
  const clean = content.trim().slice(0, 60);
  if (!clean) {
    await clearMyNote(userId);
    return;
  }
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const { error } = await supabase.from("user_notes").upsert(
    {
      user_id: userId,
      content: clean,
      created_at: new Date().toISOString(),
      expires_at: expiresAt,
    },
    { onConflict: "user_id" }
  );
  if (error) {
    throw new Error("Hãy chạy orbit_v2.sql trên Supabase để đăng ghi chú 24h.");
  }
}

export async function clearMyNote(userId: string): Promise<void> {
  await supabase.from("user_notes").delete().eq("user_id", userId);
}

export async function startDirectChat(targetEmail: string): Promise<string> {
  const clean = targetEmail.trim().toLowerCase();
  const primary = await supabase.rpc("start_direct_chat", {
    p_target_email: clean,
  });
  if (!primary.error && primary.data) {
    return extractConversationId(primary.data);
  }
  const alt = await supabase.rpc("start_direct_chat", {
    target_email: clean,
  });
  if (!alt.error && alt.data) {
    return extractConversationId(alt.data);
  }
  throw new Error(
    primary.error?.message ||
      alt.error?.message ||
      "Không tìm thấy tài khoản với email này."
  );
}

export async function createGroupChat(params: {
  groupName: string;
  creatorId: string;
  creatorEmail?: string | null;
  memberUserIds?: string[];
  memberEmails?: string[];
}): Promise<string> {
  const cleanName = params.groupName.trim();
  if (!cleanName) throw new Error("Vui lòng nhập tên nhóm.");

  const { data: conv, error: convErr } = await supabase
    .from("conversations")
    .insert({
      is_group: true,
      name: cleanName,
      avatar_url: "",
      wallpaper: "default",
      created_by: params.creatorId,
    })
    .select("id")
    .single();

  if (convErr || !conv) {
    throw new Error(convErr?.message || "Không thể tạo nhóm mới.");
  }

  const convId = conv.id as string;

  const { error: memErr } = await supabase.from("conversation_members").insert({
    conversation_id: convId,
    user_id: params.creatorId,
    user_email: params.creatorEmail || "",
    role: "admin",
  });
  if (memErr) throw new Error(memErr.message);

  const invitedSet = new Set<string>([params.creatorId]);
  for (const uid of params.memberUserIds ?? []) {
    if (invitedSet.has(uid)) continue;
    invitedSet.add(uid);
    try {
      await inviteUserToConversation(convId, uid);
    } catch {
      // ignore individual invite failure
    }
  }

  const emails = (params.memberEmails ?? [])
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  for (const email of emails) {
    try {
      const matches = await discoverUsers(email);
      const exact = matches.find((u) => u.email.toLowerCase() === email);
      if (exact && !invitedSet.has(exact.user_id)) {
        invitedSet.add(exact.user_id);
        await inviteUserToConversation(convId, exact.user_id);
      }
    } catch {
      // skip unmatched
    }
  }

  return convId;
}

export async function updateConversation(
  conversationId: string,
  updates: { name?: string; avatar_url?: string; wallpaper?: string }
): Promise<Conversation> {
  const payload: Record<string, string> = {};
  if (updates.name !== undefined) payload.name = updates.name.trim();
  if (updates.avatar_url !== undefined) payload.avatar_url = updates.avatar_url;
  if (updates.wallpaper !== undefined) payload.wallpaper = updates.wallpaper || "default";

  const { data, error } = await supabase
    .from("conversations")
    .update(payload)
    .eq("id", conversationId)
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  return data as Conversation;
}

export async function leaveConversation(
  conversationId: string,
  userId: string
): Promise<void> {
  const { error } = await supabase
    .from("conversation_members")
    .delete()
    .eq("conversation_id", conversationId)
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
}

export function getMemberDisplayName(member?: ConversationMember | null): string {
  if (!member) return "Thành viên";
  if (member.nickname?.trim()) return member.nickname.trim();
  if (member.username?.trim()) return member.username.trim();
  if (member.user_email) return member.user_email.split("@")[0];
  return "Thành viên";
}

export function getConversationTitle(
  conv: ConversationWithDetails,
  myUserId: string
): string {
  if (conv.is_group) return conv.name?.trim() || "Nhóm Orbit";
  const other = conv.members.find((m) => m.user_id !== myUserId);
  if (other) return getMemberDisplayName(other);
  return conv.name?.trim() || "Cuộc trò chuyện";
}

export function getConversationAvatar(
  conv: ConversationWithDetails,
  myUserId: string
): string | null {
  if (conv.is_group) return conv.avatar_url || null;
  const other = conv.members.find((m) => m.user_id !== myUserId);
  return other?.avatar_url || conv.avatar_url || null;
}
