import { supabase } from "@/lib/supabase";
import type {
  Conversation,
  DiscoverableUser,
  Friendship,
} from "@/types/database";

export async function discoverUsers(query = ""): Promise<DiscoverableUser[]> {
  const { data, error } = await supabase.rpc("discover_users", {
    p_query: query.trim(),
  });
  if (error) throw new Error(error.message);
  return (data as DiscoverableUser[] | null) ?? [];
}

export async function listMyFriendships(userId: string): Promise<Friendship[]> {
  const { data, error } = await supabase
    .from("friendships")
    .select("*")
    .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return (data as Friendship[] | null) ?? [];
}

export async function sendFriendRequest(
  requesterId: string,
  addresseeId: string
): Promise<void> {
  const { error } = await supabase.from("friendships").insert({
    requester_id: requesterId,
    addressee_id: addresseeId,
    status: "pending",
  });
  if (error && error.code !== "23505") {
    throw new Error(error.message);
  }
}

export async function acceptFriendRequest(friendshipId: string): Promise<void> {
  const { error } = await supabase
    .from("friendships")
    .update({ status: "accepted" })
    .eq("id", friendshipId);
  if (error) throw new Error(error.message);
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
    p_conv_id: conversationId,
    p_target_user_id: targetUserId,
  });
  if (error) throw new Error(error.message);
}

export async function startDirectChatById(
  targetUserId: string
): Promise<Conversation> {
  const { data, error } = await supabase.rpc("start_direct_chat_by_id", {
    p_target_user_id: targetUserId,
  });
  if (error) throw new Error(error.message);
  return data as Conversation;
}
