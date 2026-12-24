import { supabase } from "@/lib/supabase";
import type { ActivityLog } from "@/types/database";

export async function listProjectActivities(
  projectId: string,
  limit = 30
): Promise<ActivityLog[]> {
  const { data, error } = await supabase
    .from("activity_logs")
    .select("*")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error(error.message);
  }
  return (data as ActivityLog[] | null) ?? [];
}

export async function logProjectActivity(
  projectId: string,
  actorId: string | null,
  actorName: string,
  action: string
): Promise<void> {
  if (!actorId || !action.trim()) return;
  try {
    await supabase.from("activity_logs").insert({
      project_id: projectId,
      actor_id: actorId,
      actor_name: actorName.trim() || "Thành viên",
      action: action.trim(),
    });
  } catch {
    // Non-blocking audit log (keeps UX smooth even before v2_wave_c.sql is applied)
  }
}
