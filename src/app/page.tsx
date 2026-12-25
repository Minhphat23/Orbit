"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { OrbitLogo } from "@/components/OrbitLogo";
import { useOrbit } from "@/components/ThemeProvider";

export default function HomePage() {
  const router = useRouter();
  const { authReady, userId, theme, toggleTheme } = useOrbit();

  useEffect(() => {
    if (authReady && userId) {
      router.replace("/chat");
    }
  }, [authReady, userId, router]);

  return (
    <main className="flex min-h-screen flex-col bg-page text-ink">
      <header className="porcelain-glass sticky top-0 z-10 border-b border-line">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <OrbitLogo size={34} />
            <span className="text-lg font-bold tracking-tight text-ink">
              Orbit
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-muted transition hover:text-ink"
              title="Đổi chế độ Sáng / Tối"
            >
              {theme === "dark" ? "Sáng" : "Tối"}
            </button>
            <Link
              href="/login"
              className="rounded-full bg-cobalt px-4 py-2 text-xs font-semibold text-white transition hover:bg-cobalt-hover"
            >
              Đăng nhập
            </Link>
          </div>
        </div>
      </header>

      <section className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-4 py-16 text-center sm:px-6">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 py-1 text-xs font-medium text-stone-blue">
          Porcelain &amp; Cobalt · Nhắn tin thế hệ mới
        </span>

        <h1 className="mt-6 max-w-2xl text-4xl font-bold tracking-tight text-ink sm:text-5xl">
          Liên lạc tinh gọn, mượt mà trên mọi thiết bị.
        </h1>

        <p className="mt-4 max-w-xl text-base leading-relaxed text-muted">
          Orbit là không gian nhắn tin 1-1 và nhóm theo thời gian thực với tin
          nhắn thoại nhanh, kết bạn trực tiếp và trợ lý AI tích hợp ngay trong
          khung chat.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/login"
            className="rounded-full bg-cobalt px-6 py-3 text-sm font-semibold text-white transition hover:bg-cobalt-hover"
          >
            Bắt đầu nhắn tin
          </Link>
          <Link
            href="/login"
            className="rounded-full border border-line bg-surface px-6 py-3 text-sm font-semibold text-ink transition hover:border-cobalt/40"
          >
            Đăng nhập bằng Google
          </Link>
        </div>

        <div className="mt-14 grid w-full max-w-3xl grid-cols-1 gap-4 text-left sm:grid-cols-3">
          {[
            {
              title: "Realtime siêu mượt",
              desc: "Nhắn tin 1-1, tạo nhóm, gửi ảnh nén nhẹ, tin nhắn thoại và thả cảm xúc tức thì.",
            },
            {
              title: "Kết bạn không rườm rà",
              desc: "Tìm kiếm theo tên hoặc email, gửi lời mời kết bạn và thêm thẳng vào nhóm.",
            },
            {
              title: "Orbit AI tinh tế",
              desc: "Tóm tắt đoạn chat dài hoặc hỏi đáp nhanh mà không rời khỏi cuộc trò chuyện.",
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-2xl border border-line bg-surface p-5"
            >
              <h2 className="text-sm font-semibold text-ink">{item.title}</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
