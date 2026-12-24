"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

interface AuthGuardProps {
  children: ReactNode;
}

function hasOAuthParams(): boolean {
  if (typeof window === "undefined") return false;
  const search = new URLSearchParams(window.location.search);
  return (
    search.has("code") ||
    window.location.hash.includes("access_token=") ||
    window.location.hash.includes("refresh_token=")
  );
}

export default function AuthGuard({ children }: AuthGuardProps) {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);

  useEffect(() => {
    let active = true;
    const pendingOAuth = hasOAuthParams();

    const checkSession = async () => {
      // Wait for PKCE code exchange before deciding whether user is logged in
      const search = new URLSearchParams(window.location.search);
      const code = search.get("code");
      if (code) {
        await supabase.auth.exchangeCodeForSession(code).catch(() => {});
        search.delete("code");
        const cleanQuery = search.toString();
        const cleanUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ""}`;
        window.history.replaceState({}, "", cleanUrl);
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!active) return;

      if (!session) {
        // Give implicit hash token a brief moment if present
        if (pendingOAuth && window.location.hash.includes("access_token=")) {
          return;
        }
        setAuthenticated(false);
        setChecking(false);
        router.replace("/login");
        return;
      }

      setAuthenticated(true);
      setChecking(false);
    };

    void checkSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;

      if (session) {
        setAuthenticated(true);
        setChecking(false);
      } else if (event === "SIGNED_OUT") {
        setAuthenticated(false);
        setChecking(false);
        router.replace("/login");
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [router]);

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        Đang kiểm tra đăng nhập...
      </div>
    );
  }

  if (!authenticated) {
    return null;
  }

  return <>{children}</>;
}
