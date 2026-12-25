import { callOrbitAi } from "@/lib/aiClient";
import { supabase } from "@/lib/supabase";

declare global {
  interface Window {
    __ORBIT_FCM_TOKEN__?: string;
    OrbitNative?: {
      getFcmToken?: () => string;
    };
  }
}

export async function saveDevicePushToken(
  userId: string,
  token: string,
  platform: "android" | "ios" | "web" = "android"
): Promise<void> {
  const clean = token.trim();
  if (!userId || clean.length < 12) return;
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

/**
 * Listens for native Android FCM token injected by MainActivity.java and persists it to Supabase.
 */
export function attachNativeFcmBridge(userId: string): () => void {
  if (typeof window === "undefined" || !userId) return () => {};

  const trySave = (token?: string | null) => {
    if (token && token.trim().length >= 12) {
      void saveDevicePushToken(userId, token.trim(), "android");
    }
  };

  // Immediate check (in case MainActivity already injected token before React mounted)
  trySave(window.__ORBIT_FCM_TOKEN__);
  trySave(window.OrbitNative?.getFcmToken?.());

  const onTokenEvent = (ev: Event) => {
    const custom = ev as CustomEvent<string>;
    trySave(custom.detail || window.__ORBIT_FCM_TOKEN__);
  };

  window.addEventListener("orbit-fcm-token", onTokenEvent);

  // Delayed check for async FirebaseMessaging.getToken()
  const timer = setTimeout(() => {
    trySave(window.__ORBIT_FCM_TOKEN__);
    trySave(window.OrbitNative?.getFcmToken?.());
  }, 3000);

  return () => {
    window.removeEventListener("orbit-fcm-token", onTokenEvent);
    clearTimeout(timer);
  };
}

/**
 * Fire-and-forget push notification trigger via Vercel FCM HTTP v1 API.
 */
export function triggerConversationPush(params: {
  conversationId: string;
  title: string;
  body: string;
  senderName: string;
  type?: "message" | "call";
}): void {
  void callOrbitAi("/api/push/send", params).catch(() => {
    // Push is best-effort and must never block messaging
  });
}
