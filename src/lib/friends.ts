import { supabase } from "@/lib/supabase";
import type { DiscoverableUser, Friendship } from "@/types/orbit";

export async function discoverUsers(
  query = ""
): Promise<DiscoverableUser[]> {
  const q = query.trim();

  // Try Orbit v1 parameter name first, then legacy p_query, then direct profiles fallback
  const first = await supabase.rpc("discover_users", { search_query: q });
  if (!first.error) {
    return (first.data ?? []) as DiscoverableUser[];
  }

  const second = await supabase.rpc("discover_users", { p_query: q });
  if (!second.error) {
    return (second.data ?? []) as DiscoverableUser[];
  }

  let profQuery = supabase
    .from("profiles")
    .select("id, username, avatar_url")
    .limit(40);
  if (q) {
    profQuery = profQuery.ilike("username", `%${q}%`);
  }
  const { data: profs, error: profErr } = await profQuery;
  if (profErr) throw new Error(profErr.message);

  return (profs ?? []).map((p) => ({
    user_id: p.id as string,
    username: (p.username as string | null) || "Người dùng Orbit",
    avatar_url: (p.avatar_url as string | null) ?? null,
    email: "",
  }));
}

export async function listMyFriendships(userId: string): Promise<Friendship[]> {
  const { data, error } = await supabase
    .from("friendships")
    .select("*")
    .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
    .order("updated_at", { ascending: false });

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
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  return data as Friendship;
}

export async function acceptFriendRequest(
  friendshipId: string
): Promise<Friendship> {
  const { data, error } = await supabase
    .from("friendships")
    .update({ status: "accepted", updated_at: new Date().toISOString() })
    .eq("id", friendshipId)
    .select("*")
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
  const { error } = await supabase.rpc("invite_user_to_conversation", {
    p_conversation_id: conversationId,
    p_target_user_id: targetUserId,
  });
  if (error) throw new Error(error.message);
}

export async function startDirectChatById(
  targetUserId: string
): Promise<string> {
  const { data, error } = await supabase.rpc("start_direct_chat_by_id", {
    target_user_id: targetUserId,
  });
  if (error) throw new Error(error.message);
  return data as string;
}
