import { generateInviteCode } from "@/lib/projects";
import { supabase } from "@/lib/supabase";
import type {
  ChatMessage,
  Conversation,
  ConversationMember,
} from "@/types/database";

export interface ChatWallpaperPreset {
  id: string;
  label: string;
  css: string;
}

export const CHAT_WALLPAPERS: ChatWallpaperPreset[] = [
  { id: "default", label: "Kính mờ", css: "transparent" },
  {
    id: "sunset",
    label: "Hoàng hôn",
    css: "linear-gradient(135deg, rgba(251,146,60,0.22) 0%, rgba(236,72,153,0.22) 55%, rgba(139,92,246,0.25) 100%)",
  },
  {
    id: "ocean",
    label: "Biển xanh",
    css: "linear-gradient(135deg, rgba(14,165,233,0.22) 0%, rgba(59,130,246,0.22) 50%, rgba(99,102,241,0.24) 100%)",
  },
  {
    id: "sakura",
    label: "Sakura",
    css: "linear-gradient(135deg, rgba(251,207,232,0.45) 0%, rgba(254,240,138,0.28) 55%, rgba(221,214,254,0.4) 100%)",
  },
  {
    id: "aurora",
    label: "Cực quang",
    css: "linear-gradient(135deg, rgba(16,185,129,0.22) 0%, rgba(6,182,212,0.24) 55%, rgba(99,102,241,0.24) 100%)",
  },
  {
    id: "midnight",
    label: "Đêm sao",
    css: "radial-gradient(circle at 20% 20%, rgba(99,102,241,0.3), transparent 45%), linear-gradient(160deg, rgba(15,23,42,0.88), rgba(30,27,75,0.88))",
  },
];

export function getWallpaperStyle(wallpaper: string): React.CSSProperties {
  if (!wallpaper || wallpaper === "default") return {};
  if (wallpaper.startsWith("http://") || wallpaper.startsWith("https://")) {
    return {
      backgroundImage: `linear-gradient(rgba(255,255,255,0.18), rgba(255,255,255,0.18)), url(${wallpaper})`,
      backgroundSize: "cover",
      backgroundPosition: "center",
    };
  }
  const preset = CHAT_WALLPAPERS.find((w) => w.id === wallpaper);
  if (preset && preset.css !== "transparent") {
    return { background: preset.css };
  }
  return {};
}

export interface ConversationWithMembers extends Conversation {
  members: ConversationMember[];
}

export async function listMyConversations(
  userId: string
): Promise<ConversationWithMembers[]> {
  const { data: myRows, error: myErr } = await supabase
    .from("conversation_members")
    .select("conversation_id")
    .eq("user_id", userId);

  if (myErr) throw new Error(myErr.message);
  const convIds = (myRows ?? []).map((r) => r.conversation_id as string);
  if (convIds.length === 0) return [];

  const [{ data: convs, error: cErr }, { data: allMembers, error: mErr }] =
    await Promise.all([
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

  if (cErr) throw new Error(cErr.message);
  if (mErr) throw new Error(mErr.message);

  const membersByConv = new Map<string, ConversationMember[]>();
  for (const m of (allMembers as ConversationMember[] | null) ?? []) {
    const list = membersByConv.get(m.conversation_id) ?? [];
    list.push(m);
    membersByConv.set(m.conversation_id, list);
  }

  return ((convs as Conversation[] | null) ?? []).map((c) => ({
    ...c,
    members: membersByConv.get(c.id) ?? [],
  }));
}

export async function createGroupConversation(input: {
  name: string;
  userId: string;
  userEmail: string;
  linkedProjectId?: string | null;
}): Promise<Conversation> {
  const name = input.name.trim();
  if (!name) throw new Error("Tên nhóm chat không được để trống.");

  const inviteCode = generateInviteCode(6);
  const { data, error } = await supabase
    .from("conversations")
    .insert({
      name,
      is_group: true,
      invite_code: inviteCode,
      linked_project_id: input.linkedProjectId || null,
      created_by: input.userId,
    })
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  const conv = data as Conversation;

  const { error: memErr } = await supabase.from("conversation_members").insert({
    conversation_id: conv.id,
    user_id: input.userId,
    user_email: input.userEmail,
    role: "admin",
  });

  if (memErr) throw new Error(memErr.message);
  return conv;
}

export async function startDirectChatByEmail(
  targetEmail: string
): Promise<Conversation> {
  const { data, error } = await supabase.rpc("start_direct_chat", {
    p_target_email: targetEmail.trim(),
  });
  if (error) throw new Error(error.message);
  return data as Conversation;
}

export async function joinGroupConversationByCode(
  inviteCode: string
): Promise<Conversation> {
  const { data, error } = await supabase.rpc("join_conversation_by_code", {
    p_invite_code: inviteCode.trim().toUpperCase(),
  });
  if (error) throw new Error(error.message);
  return data as Conversation;
}

export async function listMessages(
  conversationId: string,
  options?: { limit?: number; before?: string }
): Promise<{ messages: ChatMessage[]; hasMore: boolean }> {
  const limit = options?.limit ?? 30;
  let query = supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(limit + 1);

  if (options?.before) {
    query = query.lt("created_at", options.before);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const rows = (data as ChatMessage[] | null) ?? [];
  const hasMore = rows.length > limit;
  const sliced = hasMore ? rows.slice(0, limit) : rows;
  return { messages: sliced.reverse(), hasMore };
}

export async function sendMessage(input: {
  conversationId: string;
  senderId: string;
  senderName: string;
  content?: string;
  imageUrl?: string;
  audioUrl?: string;
  vanishMinutes?: number | null;
}): Promise<ChatMessage> {
  const content = input.content?.trim() ?? "";
  const imageUrl = input.imageUrl?.trim() ?? "";
  const audioUrl = input.audioUrl?.trim() ?? "";
  if (!content && !imageUrl && !audioUrl) {
    throw new Error("Nhập tin nhắn, chọn ảnh hoặc ghi âm trước khi gửi.");
  }

  const vanishAt =
    input.vanishMinutes && input.vanishMinutes > 0
      ? new Date(Date.now() + input.vanishMinutes * 60 * 1000).toISOString()
      : null;

  const payload: Record<string, unknown> = {
    conversation_id: input.conversationId,
    sender_id: input.senderId,
    sender_name: input.senderName.trim() || "Thành viên",
    content,
    image_url: imageUrl,
    vanish_at: vanishAt,
  };
  if (audioUrl) {
    payload.audio_url = audioUrl;
  }

  const { data, error } = await supabase
    .from("messages")
    .insert(payload)
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  return data as ChatMessage;
}

export async function updateConversationMeta(
  conversationId: string,
  updates: Partial<
    Pick<Conversation, "name" | "avatar_url" | "wallpaper" | "linked_project_id">
  >
): Promise<Conversation> {
  const { data, error } = await supabase
    .from("conversations")
    .update(updates)
    .eq("id", conversationId)
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  return data as Conversation;
}
