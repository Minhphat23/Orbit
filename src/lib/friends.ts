import { supabase } from "@/lib/supabase";
import type { DiscoverableUser, Friendship } from "@/types/orbit";

function extractConversationId(data: unknown): string {
  if (typeof data === "string" && data) return data;
  if (data && typeof data === "object" && "id" in data) {
    const id = (data as { id?: unknown }).id;
    if (typeof id === "string" && id) return id;
  }
  if (Array.isArray(data) && data.length > 0) {
    return extractConversationId(data[0]);
  }
  throw new Error("Không nhận được mã cuộc trò chuyện từ máy chủ.");
}

export async function discoverUsers(
  query = ""
): Promise<DiscoverableUser[]> {
  const q = query.trim();

  // Live Supabase signature: discover_users(p_query text default '')
  const primary = await supabase.rpc("discover_users", { p_query: q });
  if (!primary.error) {
    return ((primary.data ?? []) as DiscoverableUser[]).map((u) => ({
      user_id: u.user_id,
      email: u.email || "",
      username: u.username || (u.email ? u.email.split("@")[0] : "Người dùng Orbit"),
      avatar_url: u.avatar_url || "",
    }));
  }

  // Fallback if search_query signature is installed instead
  const alt = await supabase.rpc("discover_users", { search_query: q });
  if (!alt.error) {
    return ((alt.data ?? []) as DiscoverableUser[]).map((u) => ({
      user_id: u.user_id,
      email: u.email || "",
      username: u.username || (u.email ? u.email.split("@")[0] : "Người dùng Orbit"),
      avatar_url: u.avatar_url || "",
    }));
  }

  // Safe table fallback using profiles.user_id
  let profQuery = supabase
    .from("profiles")
    .select("user_id, username, avatar_url")
    .limit(40);
  if (q) {
    profQuery = profQuery.ilike("username", `%${q}%`);
  }
  const { data: profs, error: profErr } = await profQuery;
  if (profErr) throw new Error(profErr.message);

  return (profs ?? []).map((p) => ({
    user_id: p.user_id as string,
    username: (p.username as string) || "Người dùng Orbit",
    avatar_url: (p.avatar_url as string) || "",
    email: "",
  }));
}

export async function listMyFriendships(userId: string): Promise<Friendship[]> {
  const { data, error } = await supabase
    .from("friendships")
    .select("id, requester_id, addressee_id, status, created_at")
    .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return (data ?? []) as Friendship[];
}

export async function sendFriendRequest(
  requesterId: string,
  addresseeId: string
): Promise<Friendship> {
  const { data, error } = await supabase
    .from("friendships")
    .insert({
      requester_id: requesterId,
      addressee_id: addresseeId,
      status: "pending",
    })
    .select("id, requester_id, addressee_id, status, created_at")
    .single();

  if (error) throw new Error(error.message);
  return data as Friendship;
}

export async function acceptFriendRequest(
  friendshipId: string
): Promise<Friendship> {
  const { data, error } = await supabase
    .from("friendships")
    .update({ status: "accepted" })
    .eq("id", friendshipId)
    .select("id, requester_id, addressee_id, status, created_at")
    .single();

  if (error) throw new Error(error.message);
  return data as Friendship;
}

export async function removeFriendship(friendshipId: string): Promise<void> {
  const { error } = await supabase
    .from("friendships")
    .delete()
    .eq("id", friendshipId);
  if (error) throw new Error(error.message);
}

export async function inviteUserToConversation(
  conversationId: string,
  targetUserId: string
): Promise<void> {
  // Live Supabase signature: invite_user_to_conversation(p_conv_id uuid, p_target_user_id uuid)
  const primary = await supabase.rpc("invite_user_to_conversation", {
    p_conv_id: conversationId,
    p_target_user_id: targetUserId,
  });
  if (!primary.error) return;

  const alt = await supabase.rpc("invite_user_to_conversation", {
    p_conversation_id: conversationId,
    p_target_user_id: targetUserId,
  });
  if (alt.error) {
    throw new Error(primary.error.message || alt.error.message);
  }
}

export async function startDirectChatById(
  targetUserId: string
): Promise<string> {
  // Live Supabase signature: start_direct_chat_by_id(p_target_user_id uuid) returns conversations row
  const primary = await supabase.rpc("start_direct_chat_by_id", {
    p_target_user_id: targetUserId,
  });
  if (!primary.error && primary.data) {
    return extractConversationId(primary.data);
  }

  const alt = await supabase.rpc("start_direct_chat_by_id", {
    target_user_id: targetUserId,
  });
  if (!alt.error && alt.data) {
    return extractConversationId(alt.data);
  }

  throw new Error(
    primary.error?.message ||
      alt.error?.message ||
      "Không thể mở cuộc trò chuyện."
  );
}
