"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  applyFontSize,
  readFontSize,
  type OrbitFontSize,
} from "@/lib/fontSize";
import {
  getDisplayName,
  getMyProfile,
  pingMyOnlinePresence,
} from "@/lib/profile";
import { saveRecentAccount } from "@/lib/recentAccounts";
import { supabase } from "@/lib/supabase";
import type { OrbitTheme, Profile } from "@/types/orbit";

interface OrbitContextValue {
  theme: OrbitTheme;
  resolvedTheme: "light" | "dark";
  setTheme: (next: OrbitTheme) => void;
  toggleTheme: () => void;
  fontSize: OrbitFontSize;
  setFontSize: (next: OrbitFontSize) => void;
  userId: string | null;
  userEmail: string | null;
  profile: Profile | null;
  setProfile: React.Dispatch<React.SetStateAction<Profile | null>>;
  authReady: boolean;
}

const OrbitContext = createContext<OrbitContextValue | null>(null);

function readSavedTheme(): OrbitTheme {
  if (typeof window === "undefined") return "system";
  try {
    const raw = localStorage.getItem("orbit_theme");
    if (raw === "dark" || raw === "light" || raw === "system") return raw;
    return "system";
  } catch {
    return "system";
  }
}

function getSystemResolvedTheme(): "light" | "dark" {
  if (typeof window === "undefined" || !window.matchMedia) return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function applyResolvedTheme(mode: OrbitTheme): "light" | "dark" {
  const resolved: "light" | "dark" =
    mode === "system" ? getSystemResolvedTheme() : mode;
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", resolved);
  }
  return resolved;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<OrbitTheme>("system");
  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">("light");
  const [fontSize, setFontSizeState] = useState<OrbitFontSize>("md");
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const setTheme = useCallback((next: OrbitTheme) => {
    setThemeState(next);
    const resolved = applyResolvedTheme(next);
    setResolvedTheme(resolved);
    try {
      localStorage.setItem("orbit_theme", next);
    } catch {
      // ignore
    }
  }, []);

  const toggleTheme = useCallback(() => {
    const next: OrbitTheme = resolvedTheme === "dark" ? "light" : "dark";
    setTheme(next);
  }, [resolvedTheme, setTheme]);

  const setFontSize = useCallback((next: OrbitFontSize) => {
    setFontSizeState(next);
    applyFontSize(next);
  }, []);

  useEffect(() => {
    const saved = readSavedTheme();
    const resolved = applyResolvedTheme(saved);
    const savedFont = readFontSize();
    applyFontSize(savedFont);

    const rafId = requestAnimationFrame(() => {
      setThemeState(saved);
      setResolvedTheme(resolved);
      setFontSizeState(savedFont);
    });

    if (typeof window === "undefined" || !window.matchMedia) {
      return () => cancelAnimationFrame(rafId);
    }

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemChange = () => {
      if (readSavedTheme() === "system") {
        const nextResolved = mq.matches ? "dark" : "light";
        document.documentElement.setAttribute("data-theme", nextResolved);
        setResolvedTheme(nextResolved);
      }
    };
    mq.addEventListener("change", onSystemChange);

    return () => {
      cancelAnimationFrame(rafId);
      mq.removeEventListener("change", onSystemChange);
    };
  }, []);

  useEffect(() => {
    let active = true;

    const syncNativeSession = (
      uid: string,
      displayName: string,
      accessToken: string,
      refreshToken: string,
      expiresAt: number
    ) => {
      try {
        const native = (
          window as unknown as {
            OrbitNative?: {
              syncAuthSessionFull?: (
                supabaseUrl: string,
                anonKey: string,
                jwt: string,
                uid: string,
                senderName: string,
                refreshToken: string,
                expiresAtSec: string
              ) => void;
              syncAuthSession?: (
                supabaseUrl: string,
                anonKey: string,
                jwt: string,
                uid: string,
                senderName: string
              ) => void;
              clearAuthSession?: () => void;
            };
          }
        ).OrbitNative;
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
        const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
        if (url && anon && accessToken) {
          if (native?.syncAuthSessionFull) {
            native.syncAuthSessionFull(
              url,
              anon,
              accessToken,
              uid,
              displayName,
              refreshToken || "",
              String(expiresAt || 0)
            );
          } else if (native?.syncAuthSession) {
            native.syncAuthSession(url, anon, accessToken, uid, displayName);
          }
        }
      } catch {
        // ignore outside Android APK
      }
    };

    const clearNativeSession = () => {
      try {
        const native = (
          window as unknown as {
            OrbitNative?: { clearAuthSession?: () => void };
          }
        ).OrbitNative;
        native?.clearAuthSession?.();
      } catch {
        // ignore outside Android APK
      }
    };

    const loadProfile = async (
      uid: string,
      email: string | null,
      provider: "google" | "email",
      accessToken: string,
      refreshToken: string,
      expiresAt: number
    ) => {
      const prof = await getMyProfile(uid);
      if (!active) return;
      setProfile(prof);
      const shownName = getDisplayName(prof, email);
      syncNativeSession(uid, shownName, accessToken, refreshToken, expiresAt);
      if (email) {
        saveRecentAccount({
          id: uid,
          email,
          username: shownName,
          avatar_url: prof?.avatar_url ?? null,
          provider,
        });
      }
    };

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      const user = session?.user ?? null;
      setUserId(user?.id ?? null);
      setUserEmail(user?.email ?? null);
      setAuthReady(true);
      if (user) {
        const provider =
          user.app_metadata?.provider === "google" ? "google" : "email";
        void loadProfile(
          user.id,
          user.email ?? null,
          provider,
          session?.access_token ?? "",
          session?.refresh_token ?? "",
          session?.expires_at ?? 0
        );
      } else {
        setProfile(null);
        clearNativeSession();
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Online Presence Heartbeat (every 60s when user enables show_online)
  useEffect(() => {
    if (!userId || profile?.show_online === false) return;
    void pingMyOnlinePresence(userId);
    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        void pingMyOnlinePresence(userId);
      }
    }, 60_000);
    return () => clearInterval(id);
  }, [userId, profile?.show_online]);

  const value = useMemo<OrbitContextValue>(
    () => ({
      theme,
      resolvedTheme,
      setTheme,
      toggleTheme,
      fontSize,
      setFontSize,
      userId,
      userEmail,
      profile,
      setProfile,
      authReady,
    }),
    [
      theme,
      resolvedTheme,
      setTheme,
      toggleTheme,
      fontSize,
      setFontSize,
      userId,
      userEmail,
      profile,
      authReady,
    ]
  );

  return (
    <OrbitContext.Provider value={value}>{children}</OrbitContext.Provider>
  );
}

export function useOrbit(): OrbitContextValue {
  const ctx = useContext(OrbitContext);
  if (!ctx) {
    throw new Error("useOrbit must be used inside ThemeProvider");
  }
  return ctx;
}
