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
    .select("user_id, username, avatar_url, updated_at")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    console.warn("getMyProfile error:", error.message);
    return null;
  }
  return (data as Profile | null) ?? null;
}

export async function saveMyProfile(
  userId: string,
  updates: { username?: string; avatar_url?: string | null }
): Promise<Profile> {
  const payload = {
    user_id: userId,
    username: updates.username?.trim() ?? "",
    avatar_url: updates.avatar_url?.trim() ?? "",
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("profiles")
    .upsert(payload, { onConflict: "user_id" })
    .select("user_id, username, avatar_url, updated_at")
    .single();

  if (error) {
    throw new Error(`Không thể lưu hồ sơ: ${error.message}`);
  }
  return data as Profile;
}
