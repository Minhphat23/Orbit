"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import {
  DEFAULT_PREFS,
  getMyProfileAndPrefs,
  saveMyPreferences,
} from "@/lib/profile";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import type {
  ThemeId,
  UserPreferences,
  UserProfile,
} from "@/types/database";

const THEME_STORAGE_KEY = "studyflow-theme";
const VALID_THEMES: ThemeId[] = [
  "liquid-glass",
  "minimal-light",
  "midnight-dark",
  "pastel-bloom",
];

interface ThemeContextValue {
  userId: string | null;
  userEmail: string | null;
  theme: ThemeId;
  profile: UserProfile | null;
  prefs: UserPreferences | null;
  setTheme: (next: ThemeId) => Promise<void>;
  setProfile: React.Dispatch<React.SetStateAction<UserProfile | null>>;
  setPrefs: React.Dispatch<React.SetStateAction<UserPreferences | null>>;
  refreshProfile: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function applyThemeToDom(theme: ThemeId) {
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", theme);
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [theme, setThemeState] = useState<ThemeId>(() => {
    if (typeof window === "undefined") return DEFAULT_PREFS.theme;
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY) as ThemeId | null;
      return saved && VALID_THEMES.includes(saved) ? saved : DEFAULT_PREFS.theme;
    } catch {
      return DEFAULT_PREFS.theme;
    }
  });
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [prefs, setPrefs] = useState<UserPreferences | null>(null);

  useEffect(() => {
    applyThemeToDom(theme);
  }, [theme]);

  const loadForUser = useCallback(
    async (uid: string | null, email: string | null) => {
      setUserId(uid);
      setUserEmail(email);
      if (!uid || !isSupabaseConfigured) {
        setProfile(null);
        setPrefs(null);
        return;
      }
      try {
        const res = await getMyProfileAndPrefs(uid, email);
        setProfile(res.profile);
        setPrefs(res.prefs);
        setThemeState(res.prefs.theme);
        applyThemeToDom(res.prefs.theme);
      } catch {
        // Keep local theme if v2_wave_a.sql hasn't been run yet
      }
    },
    []
  );

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    supabase.auth.getSession().then(({ data }) => {
      const u = data.session?.user ?? null;
      void loadForUser(u?.id ?? null, u?.email ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const u = session?.user ?? null;
      void loadForUser(u?.id ?? null, u?.email ?? null);
    });

    return () => subscription.unsubscribe();
  }, [loadForUser]);

  const setTheme = useCallback(
    async (next: ThemeId) => {
      setThemeState(next);
      applyThemeToDom(next);
      setPrefs((prev) => (prev ? { ...prev, theme: next } : prev));
      if (userId && isSupabaseConfigured) {
        try {
          const updated = await saveMyPreferences(userId, {
            ...(prefs ?? DEFAULT_PREFS),
            theme: next,
          });
          setPrefs(updated);
        } catch {
          // Local theme still applies immediately even before SQL migration
        }
      }
    },
    [prefs, userId]
  );

  const refreshProfile = useCallback(async () => {
    await loadForUser(userId, userEmail);
  }, [loadForUser, userEmail, userId]);

  return (
    <ThemeContext.Provider
      value={{
        userId,
        userEmail,
        theme,
        profile,
        prefs,
        setTheme,
        setProfile,
        setPrefs,
        refreshProfile,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return ctx;
}
