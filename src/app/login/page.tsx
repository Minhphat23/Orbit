"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { OrbitLogo } from "@/components/OrbitLogo";
import { useOrbit } from "@/components/ThemeProvider";
import { supabase } from "@/lib/supabase";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { authReady, userId, theme, toggleTheme } = useOrbit();

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [message, setMessage] = useState<{
    type: "error" | "info";
    text: string;
  } | null>(null);

  const urlError =
    searchParams.get("error_description") || searchParams.get("error");

  useEffect(() => {
    if (authReady && userId) {
      router.replace("/chat");
    }
  }, [authReady, userId, router]);

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    setMessage(null);
    const redirectTo =
      typeof window !== "undefined" ? `${window.location.origin}/chat` : undefined;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo },
    });
    if (error) {
      setMessage({ type: "error", text: error.message });
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setLoading(true);
    setMessage(null);

    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        router.replace("/chat");
      } else {
        const { error } = await supabase.auth.signUp({
          email: email.trim(),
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
    <main className="flex min-h-screen flex-col items-center justify-center bg-page px-4 py-10 text-ink">
      <div className="w-full max-w-sm rounded-3xl border border-line bg-surface p-6 sm:p-8">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <OrbitLogo size={36} />
            <div>
              <h1 className="text-lg font-bold tracking-tight text-ink">
                Orbit
              </h1>
              <p className="text-xs text-muted">Nhắn tin &amp; Liên lạc</p>
            </div>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-full border border-line bg-page px-2.5 py-1 text-xs font-medium text-muted transition hover:text-ink"
          >
            {theme === "dark" ? "Sáng" : "Tối"}
          </button>
        </div>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={googleLoading}
          className="mt-6 flex w-full items-center justify-center gap-2.5 rounded-full border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink transition hover:border-cobalt/50 hover:bg-page disabled:opacity-60"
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

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-line" />
          <span className="text-[11px] font-medium text-muted">hoặc email</span>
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

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label
              htmlFor="orbit-email"
              className="mb-1 block text-xs font-medium text-muted"
            >
              Email
            </label>
            <input
              id="orbit-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ban@example.com"
              className="w-full rounded-xl border border-line bg-page px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-cobalt"
            />
          </div>

          <div>
            <label
              htmlFor="orbit-password"
              className="mb-1 block text-xs font-medium text-muted"
            >
              Mật khẩu
            </label>
            <input
              id="orbit-password"
              type="password"
              required
              minLength={6}
              autoComplete={
                mode === "signin" ? "current-password" : "new-password"
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-line bg-page px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-cobalt"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-full bg-cobalt py-2.5 text-sm font-semibold text-white transition hover:bg-cobalt-hover disabled:opacity-60"
          >
            {loading
              ? "Đang xử lý..."
              : mode === "signin"
                ? "Đăng nhập"
                : "Tạo tài khoản"}
          </button>
        </form>

        <div className="mt-5 text-center text-xs text-muted">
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
                Đăng ký ngay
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
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-page text-sm text-muted">
          Đang tải...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
