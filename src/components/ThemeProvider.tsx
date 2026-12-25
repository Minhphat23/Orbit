"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { getDisplayName, getMyProfile } from "@/lib/profile";
import { saveRecentAccount } from "@/lib/recentAccounts";
import { supabase } from "@/lib/supabase";
import type { OrbitTheme, Profile } from "@/types/orbit";

interface OrbitContextValue {
  theme: OrbitTheme;
  setTheme: (next: OrbitTheme) => void;
  toggleTheme: () => void;
  userId: string | null;
  userEmail: string | null;
  profile: Profile | null;
  setProfile: React.Dispatch<React.SetStateAction<Profile | null>>;
  authReady: boolean;
}

const OrbitContext = createContext<OrbitContextValue | null>(null);

function readInitialTheme(): OrbitTheme {
  if (typeof window === "undefined") return "light";
  try {
    return localStorage.getItem("orbit_theme") === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<OrbitTheme>("light");
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const setTheme = useCallback((next: OrbitTheme) => {
    setThemeState(next);
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("data-theme", next);
    }
    try {
      localStorage.setItem("orbit_theme", next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: OrbitTheme = prev === "dark" ? "light" : "dark";
      if (typeof document !== "undefined") {
        document.documentElement.setAttribute("data-theme", next);
      }
      try {
        localStorage.setItem("orbit_theme", next);
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const saved = readInitialTheme();
    document.documentElement.setAttribute("data-theme", saved);
    const id = requestAnimationFrame(() => setThemeState(saved));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    let active = true;

    const loadProfile = async (
      uid: string,
      email: string | null,
      provider: "google" | "email"
    ) => {
      const prof = await getMyProfile(uid);
      if (!active) return;
      setProfile(prof);
      if (email) {
        saveRecentAccount({
          id: uid,
          email,
          username: getDisplayName(prof, email),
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
        void loadProfile(user.id, user.email ?? null, provider);
      } else {
        setProfile(null);
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<OrbitContextValue>(
    () => ({
      theme,
      setTheme,
      toggleTheme,
      userId,
      userEmail,
      profile,
      setProfile,
      authReady,
    }),
    [theme, setTheme, toggleTheme, userId, userEmail, profile, authReady]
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
