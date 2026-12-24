import { supabase } from "@/lib/supabase";
import type {
  PeerReview,
  PeerReviewSummary,
  ProjectResource,
  TaskSubtask,
} from "@/types/database";

// --- Subtasks ---
export async function listTaskSubtasks(taskId: string): Promise<TaskSubtask[]> {
  const { data, error } = await supabase
    .from("task_subtasks")
    .select("*")
    .eq("task_id", taskId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data as TaskSubtask[] | null) ?? [];
}

export async function addTaskSubtask(
  taskId: string,
  title: string
): Promise<TaskSubtask> {
  const { data, error } = await supabase
    .from("task_subtasks")
    .insert({ task_id: taskId, title: title.trim() })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return data as TaskSubtask;
}

export async function toggleTaskSubtask(
  id: string,
  done: boolean
): Promise<void> {
  const { error } = await supabase
    .from("task_subtasks")
    .update({ done })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function deleteTaskSubtask(id: string): Promise<void> {
  const { error } = await supabase.from("task_subtasks").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

// --- Resources ---
export async function listProjectResources(
  projectId: string
): Promise<ProjectResource[]> {
  const { data, error } = await supabase
    .from("project_resources")
    .select("*")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data as ProjectResource[] | null) ?? [];
}

export async function addProjectResource(input: {
  project_id: string;
  title: string;
  url: string;
  category: string;
  added_by: string;
}): Promise<ProjectResource> {
  const cleanUrl = /^https?:\/\//i.test(input.url.trim())
    ? input.url.trim()
    : `https://${input.url.trim()}`;
  const { data, error } = await supabase
    .from("project_resources")
    .insert({ ...input, title: input.title.trim(), url: cleanUrl })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return data as ProjectResource;
}

export async function deleteProjectResource(id: string): Promise<void> {
  const { error } = await supabase
    .from("project_resources")
    .delete()
    .eq("id", id);
  if (error) throw new Error(error.message);
}

// --- Peer Reviews ---
export async function listMyPeerReviews(
  projectId: string,
  reviewerId: string
): Promise<PeerReview[]> {
  const { data, error } = await supabase
    .from("peer_reviews")
    .select("*")
    .eq("project_id", projectId)
    .eq("reviewer_id", reviewerId);
  if (error) throw new Error(error.message);
  return (data as PeerReview[] | null) ?? [];
}

export async function savePeerReview(input: {
  project_id: string;
  reviewer_id: string;
  reviewee_id: string;
  score: number;
  comment: string;
}): Promise<void> {
  const { error } = await supabase.from("peer_reviews").upsert(
    {
      ...input,
      comment: input.comment.trim(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "project_id,reviewer_id,reviewee_id" }
  );
  if (error) throw new Error(error.message);
}

export async function getPeerReviewSummary(
  projectId: string
): Promise<PeerReviewSummary[]> {
  const { data, error } = await supabase.rpc("get_project_peer_review_summary", {
    p_project_id: projectId,
  });
  if (error) throw new Error(error.message);
  return ((data as Array<{ reviewee_id: string; avg_score: number | string; review_count: number | string }> | null) ?? []).map(
    (r) => ({
      reviewee_id: r.reviewee_id,
      avg_score: Number(r.avg_score),
      review_count: Number(r.review_count),
    })
  );
}

// --- XP & Streak Gamification ---
export function getUserLevelBadge(xp = 0): {
  title: string;
  emoji: string;
  nextXp: number;
} {
  if (xp >= 500) return { title: "Huyền thoại Đồ án", emoji: "👑", nextXp: 1000 };
  if (xp >= 250) return { title: "Chiến thần Deadline", emoji: "🔥", nextXp: 500 };
  if (xp >= 100) return { title: "Chuyên cần", emoji: "⭐", nextXp: 250 };
  return { title: "Tân binh", emoji: "🌱", nextXp: 100 };
}

export async function awardUserXp(userId: string | null, deltaXp: number): Promise<void> {
  if (!userId || deltaXp <= 0) return;
  try {
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

    const { data } = await supabase
      .from("profiles")
      .select("xp, streak_days, last_active_date")
      .eq("user_id", userId)
      .maybeSingle();

    const currentXp = Number(data?.xp ?? 0);
    const currentStreak = Number(data?.streak_days ?? 0);
    const lastActive = (data?.last_active_date as string | null) ?? null;

    let nextStreak = currentStreak;
    if (lastActive !== today) {
      nextStreak = lastActive === yesterday ? currentStreak + 1 : 1;
    }

    await supabase.from("profiles").upsert(
      {
        user_id: userId,
        xp: currentXp + deltaXp,
        streak_days: nextStreak,
        last_active_date: today,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );
  } catch {
    // Non-blocking if v3_all.sql hasn't been executed yet
  }
}
