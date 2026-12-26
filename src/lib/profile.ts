import { supabase } from "@/lib/supabase";
import type { Profile } from "@/types/orbit";

export function getDisplayName(
  profile?: { username?: string | null; email?: string | null } | null,
  fallbackEmail?: string | null
): string {
  const name = profile?.username?.trim();
  if (name) return name;
  const email = profile?.email || fallbackEmail || "";
  if (email.includes("@")) return email.split("@")[0];
  return "Người dùng Orbit";
}

export async function getMyProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    console.warn("getMyProfile error:", error.message);
    return null;
  }
  if (!data) return null;
  const row = data as Profile;
  return {
    user_id: row.user_id,
    username: row.username ?? "",
    avatar_url: row.avatar_url ?? "",
    show_online: row.show_online ?? true,
    last_seen_at: row.last_seen_at ?? null,
    updated_at: row.updated_at,
  };
}

export async function saveMyProfile(
  userId: string,
  updates: {
    username?: string;
    avatar_url?: string | null;
    show_online?: boolean;
  }
): Promise<Profile> {
  const basePayload: Record<string, unknown> = {
    user_id: userId,
    updated_at: new Date().toISOString(),
  };
  if (updates.username !== undefined) {
    basePayload.username = updates.username.trim();
  }
  if (updates.avatar_url !== undefined) {
    basePayload.avatar_url = updates.avatar_url?.trim() ?? "";
  }
  if (updates.show_online !== undefined) {
    basePayload.show_online = updates.show_online;
  }

  let res = await supabase
    .from("profiles")
    .upsert(basePayload, { onConflict: "user_id" })
    .select("*")
    .single();

  if (res.error && res.error.message.includes("show_online")) {
    const fallback = { ...basePayload };
    delete fallback.show_online;
    res = await supabase
      .from("profiles")
      .upsert(fallback, { onConflict: "user_id" })
      .select("*")
      .single();
  }

  if (res.error || !res.data) {
    throw new Error(`Không thể lưu hồ sơ: ${res.error?.message || "Lỗi"}`);
  }
  const row = res.data as Profile;
  return {
    user_id: row.user_id,
    username: row.username ?? "",
    avatar_url: row.avatar_url ?? "",
    show_online: row.show_online ?? updates.show_online ?? true,
    last_seen_at: row.last_seen_at ?? null,
    updated_at: row.updated_at,
  };
}

export async function pingMyOnlinePresence(userId: string): Promise<void> {
  await supabase
    .from("profiles")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("user_id", userId);
}

export function isUserCurrentlyOnline(
  showOnline?: boolean | null,
  lastSeenAt?: string | null
): boolean {
  if (showOnline === false) return false;
  if (!lastSeenAt) return true;
  const diffMs = Date.now() - new Date(lastSeenAt).getTime();
  return diffMs < 3 * 60 * 1000;
}
