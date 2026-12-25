import type React from "react";
import { discoverUsers, inviteUserToConversation } from "@/lib/friends";
import { supabase } from "@/lib/supabase";
import type {
  Conversation,
  ConversationMember,
  ConversationWithDetails,
  Message,
  MessageReaction,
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
      .select(
        "id, name, is_group, avatar_url, wallpaper, invite_code, created_by, last_message_text, last_message_at, streak_days, last_streak_date, created_at"
      )
      .in("id", convIds)
      .order("last_message_at", { ascending: false }),
    supabase
      .from("conversation_members")
      .select("conversation_id, user_id, user_email, role, joined_at")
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
        .select("user_id, username, avatar_url")
        .in("user_id", memberIds)
    : { data: [] };

  const profileMap = new Map<string, { username: string; avatar_url: string }>();
  for (const p of profiles ?? []) {
    profileMap.set(p.user_id as string, {
      username: (p.username as string) || "",
      avatar_url: (p.avatar_url as string) || "",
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

  // Load reactions gracefully (won't fail if message_reactions table hasn't been created yet)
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
    // ignore optional reactions table absence
  }

  return msgs.map((m) => ({
    ...m,
    content: m.content ?? "",
    image_url: m.image_url ?? "",
    audio_url: m.audio_url ?? "",
    sender_name: m.sender_name ?? "",
    reactions: reactMap.get(m.id) ?? [],
  }));
}

export async function sendMessage(params: {
  conversationId: string;
  senderId: string;
  senderName?: string;
  content?: string | null;
  imageUrl?: string | null;
  audioUrl?: string | null;
  replyToId?: string | null;
  disappearMinutes?: number | null;
}): Promise<Message> {
  const vanishAt =
    params.disappearMinutes && params.disappearMinutes > 0
      ? new Date(Date.now() + params.disappearMinutes * 60_000).toISOString()
      : null;

  const basePayload = {
    conversation_id: params.conversationId,
    sender_id: params.senderId,
    sender_name: params.senderName?.trim() || "",
    content: params.content?.trim() || "",
    image_url: params.imageUrl?.trim() || "",
    audio_url: params.audioUrl?.trim() || "",
    vanish_at: vanishAt,
  };

  // Try with reply_to_id if replying; retry cleanly without it if DB hasn't added reply_to_id column yet
  const payloadWithReply = params.replyToId
    ? { ...basePayload, reply_to_id: params.replyToId }
    : basePayload;

  let res = await supabase
    .from("messages")
    .insert(payloadWithReply)
    .select("*")
    .single();

  if (res.error && params.replyToId && res.error.message.includes("reply_to_id")) {
    res = await supabase
      .from("messages")
      .insert(basePayload)
      .select("*")
      .single();
  }

  if (res.error || !res.data) {
    throw new Error(`Gửi tin nhắn thất bại: ${res.error?.message || "Lỗi không xác định"}`);
  }

  const msg = res.data as Message;
  return {
    ...msg,
    content: msg.content ?? "",
    image_url: msg.image_url ?? "",
    audio_url: msg.audio_url ?? "",
    sender_name: msg.sender_name ?? "",
    reactions: [],
  };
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
    if (error) throw new Error("Hãy chạy orbit_schema.sql trên Supabase để bật thả cảm xúc.");
    return false;
  } else {
    const { error } = await supabase
      .from("message_reactions")
      .insert({ message_id: messageId, user_id: userId, emoji });
    if (error) throw new Error("Hãy chạy orbit_schema.sql trên Supabase để bật thả cảm xúc.");
    return true;
  }
}

export async function startDirectChat(targetEmail: string): Promise<string> {
  const clean = targetEmail.trim().toLowerCase();

  // Live Supabase signature: start_direct_chat(p_target_email text) returns conversations row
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

  // Invite selected friends by userId
  const invitedSet = new Set<string>([params.creatorId]);
  for (const uid of params.memberUserIds ?? []) {
    if (invitedSet.has(uid)) continue;
    invitedSet.add(uid);
    try {
      await inviteUserToConversation(convId, uid);
    } catch {
      // keep group created even if one invite fails
    }
  }

  // Resolve any manually entered emails via discover_users and invite them
  const emails = (params.memberEmails ?? [])
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (emails.length > 0) {
    for (const email of emails) {
      try {
        const matches = await discoverUsers(email);
        const exact = matches.find((u) => u.email.toLowerCase() === email);
        if (exact && !invitedSet.has(exact.user_id)) {
          invitedSet.add(exact.user_id);
          await inviteUserToConversation(convId, exact.user_id);
        }
      } catch {
        // skip unmatched email silently
      }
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
    .select(
      "id, name, is_group, avatar_url, wallpaper, invite_code, created_by, last_message_text, last_message_at, streak_days, last_streak_date, created_at"
    )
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

export function getConversationTitle(
  conv: ConversationWithDetails,
  myUserId: string
): string {
  if (conv.is_group) return conv.name?.trim() || "Nhóm Orbit";
  const other = conv.members.find((m) => m.user_id !== myUserId);
  if (other?.username?.trim()) return other.username.trim();
  if (other?.user_email) return other.user_email.split("@")[0];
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
