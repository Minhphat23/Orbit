"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Avatar } from "@/components/Avatar";
import { OrbitLogo } from "@/components/OrbitLogo";
import { useOrbit } from "@/components/ThemeProvider";
import {
  getRecentAccounts,
  removeRecentAccount,
  type RecentAccount,
} from "@/lib/recentAccounts";
import { supabase } from "@/lib/supabase";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { authReady, userId, resolvedTheme, toggleTheme } = useOrbit();

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [recentAccounts, setRecentAccounts] = useState<RecentAccount[]>([]);
  const [message, setMessage] = useState<{
    type: "error" | "info";
    text: string;
  } | null>(null);

  // Uncontrolled refs prevent Android Vietnamese IME (Samsung Keyboard / Gboard Telex)
  // composition buffer from stalling or leaking text into the password field.
  const emailRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);

  const urlError =
    searchParams.get("error_description") || searchParams.get("error");

  useEffect(() => {
    if (authReady && userId) {
      router.replace("/chat");
    }
  }, [authReady, userId, router]);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setRecentAccounts(getRecentAccounts());
    });
    return () => cancelAnimationFrame(id);
  }, []);

  const handleGoogleSignIn = async (loginHint?: string) => {
    setGoogleLoading(true);
    setMessage(null);
    const redirectTo =
      typeof window !== "undefined" ? `${window.location.origin}/chat` : undefined;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo,
        queryParams: loginHint ? { login_hint: loginHint } : undefined,
      },
    });
    if (error) {
      setMessage({ type: "error", text: error.message });
      setGoogleLoading(false);
    }
  };

  const handleSelectRecent = (acc: RecentAccount) => {
    if (acc.provider === "google") {
      void handleGoogleSignIn(acc.email);
      return;
    }
    setMode("signin");
    if (emailRef.current) emailRef.current.value = acc.email;
    if (passwordRef.current) {
      passwordRef.current.value = "";
      passwordRef.current.focus();
    }
    setMessage({
      type: "info",
      text: `Nhập mật khẩu để đăng nhập lại vào ${acc.email}.`,
    });
  };

  const handleRemoveRecent = (
    e: React.MouseEvent,
    accountEmail: string
  ) => {
    e.stopPropagation();
    setRecentAccounts(removeRecentAccount(accountEmail));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = (emailRef.current?.value ?? "").trim();
    const password = passwordRef.current?.value ?? "";
    if (!email || !password) {
      setMessage({ type: "error", text: "Vui lòng nhập đầy đủ email và mật khẩu." });
      return;
    }
    if (!email.includes("@")) {
      setMessage({ type: "error", text: "Email không hợp lệ." });
      return;
    }

    setLoading(true);
    setMessage(null);

    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
        router.replace("/chat");
      } else {
        const { error } = await supabase.auth.signUp({
          email,
          password,
        });
        if (error) throw error;
        setMessage({
          type: "info",
          text: "Đăng ký thành công! Kiểm tra email để xác nhận hoặc đăng nhập ngay.",
        });
        setMode("signin");
      }
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Đăng nhập thất bại.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-page px-4 py-8 text-ink">
      <div className="w-full max-w-sm space-y-5">
        {/* App Brand Header */}
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-3">
            <OrbitLogo size={42} />
            <div>
              <h1 className="text-xl font-bold tracking-tight text-ink">
                Orbit
              </h1>
              <p className="text-xs text-muted">Đăng nhập để trò chuyện</p>
            </div>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-muted transition hover:text-ink"
          >
            {resolvedTheme === "dark" ? "Sáng" : "Tối"}
          </button>
        </div>

        {/* Recent Accounts Section */}
        {recentAccounts.length > 0 && (
          <section className="rounded-3xl border border-line bg-surface p-4">
            <p className="mb-2.5 text-xs font-semibold text-muted">
              Đăng nhập gần đây
            </p>
            <div className="space-y-2">
              {recentAccounts.map((acc) => (
                <div
                  key={acc.email}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleSelectRecent(acc)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      handleSelectRecent(acc);
                    }
                  }}
                  className="flex cursor-pointer items-center justify-between gap-2.5 rounded-2xl border border-line bg-page px-3 py-2.5 transition hover:border-cobalt/50"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar
                      src={acc.avatar_url}
                      name={acc.username}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">
                        {acc.username}
                      </p>
                      <p className="truncate text-[11px] text-muted">
                        {acc.email}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleRemoveRecent(e, acc.email)}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs text-muted transition hover:bg-bubble-in hover:text-ink"
                    title="Gỡ khỏi danh sách"
                    aria-label="Gỡ tài khoản gần đây"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Main Login Card */}
        <section className="rounded-3xl border border-line bg-surface p-5 sm:p-6">
          <button
            type="button"
            onClick={() => void handleGoogleSignIn()}
            disabled={googleLoading}
            className="flex w-full items-center justify-center gap-2.5 rounded-full border border-line bg-page px-4 py-2.5 text-sm font-semibold text-ink transition hover:border-cobalt/50 disabled:opacity-60"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
              />
              <path
                fill="#34A853"
                d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
              />
              <path
                fill="#EA4335"
                d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
              />
            </svg>
            {googleLoading ? "Đang chuyển tới Google..." : "Tiếp tục với Google"}
          </button>

          <div className="my-4 flex items-center gap-3">
            <div className="h-px flex-1 bg-line" />
            <span className="text-[11px] font-medium text-muted">
              hoặc tài khoản khác
            </span>
            <div className="h-px flex-1 bg-line" />
          </div>

          {(message || urlError) && (
            <div
              role="alert"
              className="mb-4 rounded-xl border px-3.5 py-2.5 text-xs font-medium"
              style={
                message?.type === "info"
                  ? {
                      borderColor: "var(--border)",
                      backgroundColor: "var(--accent-tint)",
                      color: "var(--accent)",
                    }
                  : {
                      borderColor: "var(--danger)",
                      backgroundColor: "var(--danger-bg)",
                      color: "var(--danger)",
                    }
              }
            >
              {message?.text || urlError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3" noValidate>
            <input
              ref={emailRef}
              id="orbit-email"
              name="email"
              type="text"
              inputMode="email"
              autoComplete="username"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              placeholder="Email"
              className="w-full rounded-xl border border-line bg-page px-3.5 py-2.5 text-sm text-ink placeholder:text-muted outline-none transition focus:border-cobalt"
            />

            <input
              ref={passwordRef}
              id="orbit-password"
              name="password"
              type="password"
              minLength={6}
              autoComplete={
                mode === "signin" ? "current-password" : "new-password"
              }
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="done"
              placeholder="Mật khẩu"
              className="w-full rounded-xl border border-line bg-page px-3.5 py-2.5 text-sm text-ink placeholder:text-muted outline-none transition focus:border-cobalt"
            />

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-full bg-cobalt py-2.5 text-sm font-semibold text-white transition hover:bg-cobalt-hover disabled:opacity-60"
            >
              {loading
                ? "Đang xử lý..."
                : mode === "signin"
                  ? "Đăng nhập"
                  : "Tạo tài khoản mới"}
            </button>
          </form>

          <div className="mt-4 text-center text-xs text-muted">
            {mode === "signin" ? (
              <>
                Chưa có tài khoản?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setMode("signup");
                    setMessage(null);
                  }}
                  className="font-semibold text-cobalt hover:underline"
                >
                  Đăng ký
                </button>
              </>
            ) : (
              <>
                Đã có tài khoản?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setMode("signin");
                    setMessage(null);
                  }}
                  className="font-semibold text-cobalt hover:underline"
                >
                  Đăng nhập
                </button>
              </>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[100dvh] items-center justify-center bg-page text-sm text-muted">
          Đang tải...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
