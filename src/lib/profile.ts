import { supabase } from "@/lib/supabase";
import type {
  MascotPresetId,
  MascotTone,
  ThemeId,
  UserPreferences,
  UserProfile,
} from "@/types/database";

export const THEME_OPTIONS: Array<{
  id: ThemeId;
  name: string;
  description: string;
  preview: string;
}> = [
  {
    id: "liquid-glass",
    name: "Liquid Glass",
    description: "Kính mờ trong suốt kiểu iPhone, nổi bật trên nền màu chuyển sắc",
    preview:
      "linear-gradient(135deg, #dbeafe 0%, #e0e7ff 45%, #fae8ff 100%)",
  },
  {
    id: "minimal-light",
    name: "Minimal Light",
    description: "Sáng sạch tối giản, tập trung tối đa vào nội dung công việc",
    preview: "linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%)",
  },
  {
    id: "midnight-dark",
    name: "Midnight Dark",
    description: "Nền tối dịu mắt cho sinh viên chạy deadline ban đêm",
    preview: "linear-gradient(135deg, #0f172a 0%, #1e1b4b 60%, #0f172a 100%)",
  },
  {
    id: "pastel-bloom",
    name: "Pastel Bloom",
    description: "Tông kem hồng tím nhẹ nhàng, dễ thương và truyền cảm hứng",
    preview:
      "linear-gradient(135deg, #fff1f2 0%, #fef3c7 50%, #ede9fe 100%)",
  },
];

export const MASCOT_PRESETS: Array<{
  id: MascotPresetId;
  emoji: string;
  label: string;
  tagline: string;
}> = [
  { id: "cat", emoji: "🐱", label: "Mèo Mochi", tagline: "Nhẹ nhàng nhắc việc mỗi ngày" },
  { id: "fox", emoji: "🦊", label: "Cáo Lửa", tagline: "Nhanh nhạy, bám sát deadline" },
  { id: "owl", emoji: "🦉", label: "Cú Đêm", tagline: "Đồng hành cùng hội cú đêm" },
  { id: "robot", emoji: "🤖", label: "Bot Neon", tagline: "Logic, gọn gàng, chuẩn kỹ sư" },
  { id: "dragon", emoji: "🐉", label: "Rồng Nhỏ", tagline: "Tiếp lửa cho đồ án lớn" },
];

export const MASCOT_TONES: Array<{
  id: MascotTone;
  label: string;
  sample: string;
}> = [
  {
    id: "friendly",
    label: "Thân thiện & động viên",
    sample: "Cố lên nhé! Hôm nay xử lý gọn 2 việc nhỏ là nhẹ đầu liền ✨",
  },
  {
    id: "strict",
    label: "Nghiêm khắc (chống trì hoãn)",
    sample: "Còn 2 ngày tới deadline rồi, tắt mạng xã hội và làm ngay đi!",
  },
  {
    id: "funny",
    label: "Vui tính & hài hước",
    sample: "Deadline đang gõ cửa kìa, làm xong sớm rồi đi trà sữa nhé 🧋",
  },
];

export const DEFAULT_PREFS: Omit<UserPreferences, "user_id" | "updated_at"> = {
  theme: "liquid-glass",
  ai_mascot: "cat",
  ai_mascot_name: "Mochi",
  ai_mascot_tone: "friendly",
  ai_mascot_image: "",
};

const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2MB

export function getDisplayName(
  profile: Pick<UserProfile, "username"> | null | undefined,
  email?: string | null
): string {
  const name = profile?.username?.trim();
  if (name) return name;
  if (email) return email.split("@")[0];
  return "Sinh viên";
}

export async function getMyProfileAndPrefs(
  userId: string,
  fallbackEmail?: string | null
): Promise<{ profile: UserProfile; prefs: UserPreferences }> {
  const [{ data: profileData }, { data: prefsData }] = await Promise.all([
    supabase.from("profiles").select("*").eq("user_id", userId).maybeSingle(),
    supabase
      .from("user_preferences")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);

  const now = new Date().toISOString();
  const profile: UserProfile = (profileData as UserProfile | null) ?? {
    user_id: userId,
    username: fallbackEmail ? fallbackEmail.split("@")[0] : "",
    avatar_url: "",
    updated_at: now,
  };

  const prefs: UserPreferences = (prefsData as UserPreferences | null) ?? {
    user_id: userId,
    ...DEFAULT_PREFS,
    updated_at: now,
  };

  return { profile, prefs };
}

export async function saveMyProfile(
  userId: string,
  input: { username: string; avatar_url: string }
): Promise<UserProfile> {
  const payload = {
    user_id: userId,
    username: input.username.trim(),
    avatar_url: input.avatar_url.trim(),
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("profiles")
    .upsert(payload, { onConflict: "user_id" })
    .select("*")
    .single();

  if (error) {
    throw new Error(error.message);
  }
  return data as UserProfile;
}

export async function saveMyPreferences(
  userId: string,
  input: Partial<Omit<UserPreferences, "user_id" | "updated_at">>
): Promise<UserPreferences> {
  const payload = {
    user_id: userId,
    ...DEFAULT_PREFS,
    ...input,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("user_preferences")
    .upsert(payload, { onConflict: "user_id" })
    .select("*")
    .single();

  if (error) {
    throw new Error(error.message);
  }
  return data as UserPreferences;
}

export async function uploadUserImage(
  userId: string,
  file: File,
  kind: "avatar" | "mascot"
): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Chỉ hỗ trợ tệp hình ảnh (PNG, JPG, WebP, GIF).");
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error("Ảnh phải nhỏ hơn 2MB.");
  }

  const ext = file.name.split(".").pop()?.toLowerCase() || "png";
  const safeExt = ext.replace(/[^a-z0-9]/g, "") || "png";
  const filePath = `${userId}/${kind}-${Date.now()}.${safeExt}`;

  const { error: uploadError } = await supabase.storage
    .from("avatars")
    .upload(filePath, file, { upsert: true });

  if (uploadError) {
    throw new Error(
      `Không tải được ảnh lên Storage (hãy chạy supabase/v2_wave_a.sql): ${uploadError.message}`
    );
  }

  const { data } = supabase.storage.from("avatars").getPublicUrl(filePath);
  return data.publicUrl;
}

export async function getProfilesMap(
  userIds: string[]
): Promise<Record<string, UserProfile>> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return {};

  const { data } = await supabase
    .from("profiles")
    .select("*")
    .in("user_id", uniqueIds);

  const map: Record<string, UserProfile> = {};
  for (const row of (data as UserProfile[] | null) ?? []) {
    map[row.user_id] = row;
  }
  return map;
}
