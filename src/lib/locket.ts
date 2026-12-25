import { supabase } from "@/lib/supabase";
import type { LocketPost } from "@/types/database";

export const LOCKET_EMOJIS = ["❤️", "😂", "😮", "🔥"] as const;
export type LocketEmoji = (typeof LOCKET_EMOJIS)[number];

export interface LocketReactionRow {
  post_id: string;
  user_id: string;
  emoji: LocketEmoji;
}

export async function listLocketPosts(limit = 30): Promise<{
  posts: LocketPost[];
  reactions: LocketReactionRow[];
}> {
  const { data: postsData, error: postsErr } = await supabase
    .from("locket_posts")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (postsErr) throw new Error(postsErr.message);
  const posts = (postsData as LocketPost[] | null) ?? [];

  if (posts.length === 0) {
    return { posts: [], reactions: [] };
  }

  const { data: reactData } = await supabase
    .from("locket_reactions")
    .select("post_id, user_id, emoji")
    .in(
      "post_id",
      posts.map((p) => p.id)
    );

  return {
    posts,
    reactions: (reactData as LocketReactionRow[] | null) ?? [],
  };
}

export async function createLocketPost(input: {
  authorId: string;
  authorName: string;
  imageUrl: string;
  caption: string;
  conversationId?: string | null;
}): Promise<LocketPost> {
  const { data, error } = await supabase
    .from("locket_posts")
    .insert({
      author_id: input.authorId,
      author_name: input.authorName.trim() || "Thành viên",
      image_url: input.imageUrl,
      caption: input.caption.trim(),
      conversation_id: input.conversationId || null,
    })
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  return data as LocketPost;
}

export async function deleteLocketPost(postId: string): Promise<void> {
  const { error } = await supabase
    .from("locket_posts")
    .delete()
    .eq("id", postId);
  if (error) throw new Error(error.message);
}

export async function toggleLocketReaction(
  postId: string,
  userId: string,
  emoji: LocketEmoji,
  currentlyMine: boolean
): Promise<void> {
  if (currentlyMine) {
    const { error } = await supabase
      .from("locket_reactions")
      .delete()
      .eq("post_id", postId)
      .eq("user_id", userId)
      .eq("emoji", emoji);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase
      .from("locket_reactions")
      .insert({ post_id: postId, user_id: userId, emoji });
    if (error && error.code !== "23505") throw new Error(error.message);
  }
}
