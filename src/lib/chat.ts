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
  { id: "porcelain", label: "Sứ trắng mặc định", css: "" },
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

export function getChatBackgroundStyle(
  themeBg?: string | null
): React.CSSProperties {
  if (!themeBg) return {};
  if (themeBg.startsWith("http://") || themeBg.startsWith("https://")) {
    return {
      backgroundImage: `url(${themeBg})`,
      backgroundSize: "cover",
      backgroundPosition: "center",
    };
  }
  const preset = ORBIT_CHAT_THEMES.find((t) => t.id === themeBg);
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

  const [{ data: convs, error: convErr }, { data: allMembers, error: allMemErr }] =
    await Promise.all([
      supabase
        .from("conversations")
        .select("*")
        .in("id", convIds)
        .order("updated_at", { ascending: false }),
      supabase
        .from("conversation_members")
        .select("conversation_id, user_id, role, last_read_at, joined_at")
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
        .select("id, username, avatar_url")
        .in("id", memberIds)
    : { data: [] };

  const profileMap = new Map<
    string,
    { username: string | null; avatar_url: string | null }
  >();
  for (const p of profiles ?? []) {
    profileMap.set(p.id as string, {
      username: (p.username as string | null) ?? null,
      avatar_url: (p.avatar_url as string | null) ?? null,
    });
  }

  // Fetch latest messages across conversations in a single query
  const { data: recentMsgs } = await supabase
    .from("messages")
    .select("*")
    .in("conversation_id", convIds)
    .order("created_at", { ascending: false })
    .limit(Math.max(50, convIds.length * 4));

  const lastMsgMap = new Map<string, Message>();
  for (const msg of (recentMsgs ?? []) as Message[]) {
    if (!lastMsgMap.has(msg.conversation_id)) {
      lastMsgMap.set(msg.conversation_id, msg);
    }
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
      role: (raw.role as "admin" | "member") ?? "member",
      last_read_at: raw.last_read_at as string,
      joined_at: raw.joined_at as string,
      username: prof?.username ?? null,
      avatar_url: prof?.avatar_url ?? null,
    });
    membersByConv.set(cid, list);
  }

  return ((convs ?? []) as Conversation[]).map((c) => ({
    ...c,
    members: membersByConv.get(c.id) ?? [],
    last_message: lastMsgMap.get(c.id) ?? null,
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

  const msgIds = msgs.map((m) => m.id);
  const { data: reactions } = await supabase
    .from("message_reactions")
    .select("*")
    .in("message_id", msgIds);

  const reactMap = new Map<string, MessageReaction[]>();
  for (const r of (reactions ?? []) as MessageReaction[]) {
    const list = reactMap.get(r.message_id) ?? [];
    list.push(r);
    reactMap.set(r.message_id, list);
  }

  return msgs.map((m) => ({
    ...m,
    reactions: reactMap.get(m.id) ?? [],
  }));
}

export async function sendMessage(params: {
  conversationId: string;
  senderId: string;
  content?: string | null;
  imageUrl?: string | null;
  audioUrl?: string | null;
  replyToId?: string | null;
  disappearMinutes?: number | null;
}): Promise<Message> {
  const expiresAt =
    params.disappearMinutes && params.disappearMinutes > 0
      ? new Date(Date.now() + params.disappearMinutes * 60_000).toISOString()
      : null;

  const { data, error } = await supabase
    .from("messages")
    .insert({
      conversation_id: params.conversationId,
      sender_id: params.senderId,
      content: params.content?.trim() || null,
      image_url: params.imageUrl || null,
      audio_url: params.audioUrl || null,
      reply_to_id: params.replyToId || null,
      expires_at: expiresAt,
    })
    .select("*")
    .single();

  if (error) throw new Error(`Gửi tin nhắn thất bại: ${error.message}`);

  await supabase
    .from("conversations")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", params.conversationId);

  return { ...(data as Message), reactions: [] };
}

export async function toggleReaction(
  messageId: string,
  userId: string,
  emoji: string,
  existing?: MessageReaction[]
): Promise<void> {
  const mine = (existing ?? []).find(
    (r) => r.user_id === userId && r.emoji === emoji
  );
  if (mine) {
    const { error } = await supabase
      .from("message_reactions")
      .delete()
      .eq("id", mine.id);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase
      .from("message_reactions")
      .insert({ message_id: messageId, user_id: userId, emoji });
    if (error) throw new Error(error.message);
  }
}

export async function startDirectChat(targetEmail: string): Promise<string> {
  const clean = targetEmail.trim().toLowerCase();
  const first = await supabase.rpc("start_direct_chat", {
    target_email: clean,
  });
  if (!first.error && first.data) return first.data as string;

  const second = await supabase.rpc("start_direct_chat", {
    p_other_email: clean,
  });
  if (!second.error && second.data) return second.data as string;

  throw new Error(
    first.error?.message || second.error?.message || "Không tìm thấy người dùng với email này."
  );
}

export async function createGroupChat(
  groupName: string,
  memberEmails: string[] = [],
  creatorId?: string
): Promise<string> {
  const cleanName = groupName.trim();
  const cleanEmails = memberEmails
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  // Try RPC signatures first
  const first = await supabase.rpc("create_group_chat", {
    group_name: cleanName,
    member_emails: cleanEmails,
  });
  if (!first.error && first.data) return first.data as string;

  const second = await supabase.rpc("create_group_chat", {
    p_name: cleanName,
    p_member_emails: cleanEmails,
  });
  if (!second.error && second.data) return second.data as string;

  // Fallback: create group directly via tables (works even if RPC signature differs)
  const uid = creatorId || (await supabase.auth.getUser()).data.user?.id;
  if (!uid) throw new Error("Bạn cần đăng nhập để tạo nhóm.");

  const { data: conv, error: convErr } = await supabase
    .from("conversations")
    .insert({
      is_group: true,
      name: cleanName,
      created_by: uid,
    })
    .select("id")
    .single();

  if (convErr || !conv) {
    throw new Error(
      convErr?.message || first.error?.message || "Không thể tạo nhóm."
    );
  }

  const { error: memErr } = await supabase.from("conversation_members").insert({
    conversation_id: conv.id,
    user_id: uid,
    role: "admin",
  });
  if (memErr) throw new Error(memErr.message);

  return conv.id as string;
}

export async function updateConversation(
  conversationId: string,
  updates: { name?: string | null; avatar_url?: string | null; theme_bg?: string | null }
): Promise<Conversation> {
  const { data, error } = await supabase
    .from("conversations")
    .update({ ...updates, updated_at: new Date().toISOString() })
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

export async function markConversationRead(
  conversationId: string,
  userId: string
): Promise<void> {
  await supabase
    .from("conversation_members")
    .update({ last_read_at: new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .eq("user_id", userId);
}

export function getConversationTitle(
  conv: ConversationWithDetails,
  myUserId: string
): string {
  if (conv.is_group) return conv.name?.trim() || "Nhóm Orbit";
  const other = conv.members.find((m) => m.user_id !== myUserId);
  if (other?.username?.trim()) return other.username.trim();
  if (other?.email) return other.email.split("@")[0];
  return conv.name?.trim() || "Cuộc trò chuyện";
}

export function getConversationAvatar(
  conv: ConversationWithDetails,
  myUserId: string
): string | null {
  if (conv.is_group) return conv.avatar_url;
  const other = conv.members.find((m) => m.user_id !== myUserId);
  return other?.avatar_url ?? conv.avatar_url ?? null;
}
