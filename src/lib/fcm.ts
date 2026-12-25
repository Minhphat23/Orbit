import { supabase } from "@/lib/supabase";

/**
 * Registers a device push token (FCM / APNs / Web Push) in Supabase `push_tokens`.
 * Ready to pair with Firebase Cloud Messaging (FCM) + `@capacitor/push-notifications`
 * once `google-services.json` is added to the Android project.
 */
export async function saveDevicePushToken(
  userId: string,
  token: string,
  platform: "android" | "ios" | "web" = "web"
): Promise<void> {
  const clean = token.trim();
  if (!userId || !clean) return;
  await supabase.from("push_tokens").upsert(
    {
      user_id: userId,
      token: clean,
      platform,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,token" }
  );
}
