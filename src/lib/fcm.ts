import { callOrbitAi } from "@/lib/aiClient";
import { supabase } from "@/lib/supabase";

declare global {
  interface Window {
    __ORBIT_FCM_TOKEN__?: string;
    OrbitNative?: {
      getFcmToken?: () => string;
      canDrawOverlays?: () => boolean;
      openOverlaySettings?: () => void;
      showTestBubble?: (
        convId: string,
        senderName: string,
        body: string,
        avatarUrl: string
      ) => void;
    };
  }
}

export function isAndroidNativeApp(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(window.OrbitNative);
}

export function getNativeFcmToken(): string {
  if (typeof window === "undefined") return "";
  return (
    window.OrbitNative?.getFcmToken?.() ||
    window.__ORBIT_FCM_TOKEN__ ||
    ""
  ).trim();
}

export function canDrawNativeBubbles(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return Boolean(window.OrbitNative?.canDrawOverlays?.());
  } catch {
    return false;
  }
}

export function openNativeOverlaySettings(): void {
  if (typeof window === "undefined") return;
  try {
    window.OrbitNative?.openOverlaySettings?.();
  } catch {
    // ignore outside Android APK
  }
}

export function showNativeTestBubble(
  convId: string,
  senderName: string,
  body: string,
  avatarUrl = ""
): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.OrbitNative?.showTestBubble) {
      window.OrbitNative.showTestBubble(convId, senderName, body, avatarUrl);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function saveDevicePushToken(
  userId: string,
  token: string,
  platform: "android" | "ios" | "web" = "android"
): Promise<boolean> {
  const clean = token.trim();
  if (!userId || clean.length < 12) return false;
  const { error } = await supabase.from("push_tokens").upsert(
    {
      user_id: userId,
      token: clean,
      platform,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,token" }
  );
  return !error;
}

/**
 * Persistently watches for the native Android FCM token and syncs it to Supabase `push_tokens`.
 */
export function attachNativeFcmBridge(userId: string): () => void {
  if (typeof window === "undefined" || !userId) return () => {};
  let savedToken = "";

  const trySync = () => {
    const token = getNativeFcmToken();
    if (token && token.length >= 12 && token !== savedToken) {
      savedToken = token;
      void saveDevicePushToken(userId, token, "android");
    }
  };

  trySync();

  const onTokenEvent = (ev: Event) => {
    const custom = ev as CustomEvent<string>;
    if (custom.detail) {
      window.__ORBIT_FCM_TOKEN__ = custom.detail;
    }
    trySync();
  };

  window.addEventListener("orbit-fcm-token", onTokenEvent);
  const pollId = setInterval(trySync, 3500);

  return () => {
    window.removeEventListener("orbit-fcm-token", onTokenEvent);
    clearInterval(pollId);
  };
}

export function triggerConversationPush(params: {
  conversationId: string;
  title: string;
  body: string;
  senderName: string;
  avatarUrl?: string;
  type?: "message" | "call";
}): void {
  void callOrbitAi("/api/push/send", params).catch(() => {
    // Push is best-effort and must never block messaging
  });
}
