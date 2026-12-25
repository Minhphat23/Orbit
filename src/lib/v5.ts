import { supabase } from "@/lib/supabase";
import type { ActivityLog } from "@/types/database";

// --- 1. Local Custom Wallpaper (per-device, compressed for localStorage) ---
export const WALLPAPER_STORAGE_KEY = "kabanio-custom-wallpaper";
export const WALLPAPER_BLUR_KEY = "kabanio-custom-wallpaper-blur";
export const WALLPAPER_EVENT = "kabanio:wallpaper-change";

export interface SavedWallpaper {
  dataUrl: string;
  blurPx: number;
}

export function getSavedWallpaper(): SavedWallpaper {
  if (typeof window === "undefined") return { dataUrl: "", blurPx: 4 };
  try {
    const dataUrl = window.localStorage.getItem(WALLPAPER_STORAGE_KEY) ?? "";
    const rawBlur = Number(window.localStorage.getItem(WALLPAPER_BLUR_KEY));
    const blurPx = Number.isFinite(rawBlur)
      ? Math.max(0, Math.min(24, rawBlur))
      : 4;
    return { dataUrl, blurPx };
  } catch {
    return { dataUrl: "", blurPx: 4 };
  }
}

export function saveWallpaper(dataUrl: string, blurPx: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(WALLPAPER_STORAGE_KEY, dataUrl);
    window.localStorage.setItem(WALLPAPER_BLUR_KEY, String(blurPx));
    window.dispatchEvent(new Event(WALLPAPER_EVENT));
  } catch {
    throw new Error("Ảnh quá lớn so với bộ nhớ trình duyệt, hãy chọn ảnh nhẹ hơn.");
  }
}

export function clearWallpaper(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(WALLPAPER_STORAGE_KEY);
    window.dispatchEvent(new Event(WALLPAPER_EVENT));
  } catch {
    // ignore
  }
}

export function compressWallpaperFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error("Chỉ hỗ trợ tệp hình ảnh (PNG, JPG, WebP)."));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Không thể đọc tệp ảnh."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Tệp ảnh không hợp lệ."));
      img.onload = () => {
        const maxDim = 1440;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Trình duyệt không hỗ trợ xử lý ảnh."));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

// --- 2. Task Emoji Reactions ---
export const REACTION_EMOJIS = ["🔥", "👏", "❤️"] as const;
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

export interface TaskReactionRow {
  task_id: string;
  user_id: string;
  emoji: ReactionEmoji;
}

export interface TaskReactionSummary {
  emoji: ReactionEmoji;
  count: number;
  mine: boolean;
}

export async function listTasksReactions(
  taskIds: string[]
): Promise<TaskReactionRow[]> {
  if (taskIds.length === 0) return [];
  const { data, error } = await supabase
    .from("task_reactions")
    .select("task_id, user_id, emoji")
    .in("task_id", taskIds);
  if (error) return [];
  return (data as TaskReactionRow[] | null) ?? [];
}

export async function toggleTaskReaction(
  taskId: string,
  userId: string,
  emoji: ReactionEmoji,
  currentlyMine: boolean
): Promise<void> {
  if (currentlyMine) {
    const { error } = await supabase
      .from("task_reactions")
      .delete()
      .eq("task_id", taskId)
      .eq("user_id", userId)
      .eq("emoji", emoji);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase
      .from("task_reactions")
      .insert({ task_id: taskId, user_id: userId, emoji });
    if (error && error.code !== "23505") throw new Error(error.message);
  }
}

// --- 3. Global Notifications across all user's projects ---
export interface GlobalActivityItem extends ActivityLog {
  project_name: string;
}

export async function listGlobalActivities(
  userId: string,
  limit = 20
): Promise<GlobalActivityItem[]> {
  const { data: memberships, error: memErr } = await supabase
    .from("project_members")
    .select("project_id")
    .eq("user_id", userId);

  if (memErr || !memberships || memberships.length === 0) return [];

  const projectIds = memberships.map((m) => m.project_id as string);

  const [{ data: projects }, { data: logs, error: logErr }] = await Promise.all([
    supabase.from("projects").select("id, name").in("id", projectIds),
    supabase
      .from("activity_logs")
      .select("*")
      .in("project_id", projectIds)
      .order("created_at", { ascending: false })
      .limit(limit),
  ]);

  if (logErr || !logs) return [];

  const nameMap = new Map<string, string>();
  for (const p of (projects as Array<{ id: string; name: string }> | null) ?? []) {
    nameMap.set(p.id, p.name);
  }

  return (logs as ActivityLog[]).map((log) => ({
    ...log,
    project_name: nameMap.get(log.project_id) ?? "Dự án",
  }));
}
