import Link from "next/link";

interface FeatureItem {
  icon: string;
  tag: string;
  title: string;
  description: string;
  accent: string;
}

const FEATURES: FeatureItem[] = [
  {
    icon: "✨",
    tag: "Giao diện",
    title: "Liquid Glass & 4 Theme",
    description:
      "Kính mờ hiện đại chuẩn Apple với 4 chủ đề tùy biến tức thì: Liquid Glass, Minimal Light, Midnight Dark và Pastel Bloom.",
    accent: "from-sky-500/20 to-indigo-500/20 text-indigo-600",
  },
  {
    icon: "⚡",
    tag: "Tiến độ",
    title: "Kanban kéo-thả & Đếm ngược từng giây",
    description:
      "Kéo-thả mượt mà giữa Chưa làm, Đang làm, Đã xong cùng đồng hồ đếm ngược deadline trực tiếp trên từng thẻ việc.",
    accent: "from-amber-500/20 to-orange-500/20 text-amber-600",
  },
  {
    icon: "🧠",
    tag: "Gemini AI",
    title: "8 Công cụ AI chuyên sâu",
    description:
      "Chia việc tự động, tóm tắt tiến độ, biên bản họp, chấm thử bài nộp, hỏi đáp phản biện, dàn ý Slide và soát lỗi học thuật.",
    accent: "from-violet-500/20 to-fuchsia-500/20 text-violet-600",
  },
  {
    icon: "🐾",
    tag: "Tập trung",
    title: "Linh vật AI riêng & Pomodoro + Nhạc mưa Lofi",
    description:
      "Linh vật AI đồng hành theo tính cách riêng, kết hợp đồng hồ Pomodoro 25/5 và âm thanh mưa Lofi chống xao nhãng.",
    accent: "from-emerald-500/20 to-teal-500/20 text-emerald-600",
  },
  {
    icon: "🛡️",
    tag: "Công bằng",
    title: "Minh bạch & Chống gánh team",
    description:
      "Ghi nhận điểm đóng góp tự động theo thời gian thực, đánh giá chéo ẩn danh cuối kỳ và chia quỹ nhóm rõ ràng từng khoản.",
    accent: "from-rose-500/20 to-pink-500/20 text-rose-600",
  },
  {
    icon: "📱",
    tag: "Di động",
    title: "Cài như App trên iPhone & Android + QR mời nhóm",
    description:
      "Chuẩn PWA cài trực tiếp lên màn hình chính không cần App Store, đồng bộ tức thì và quét mã QR vào nhóm trong 3 giây.",
    accent: "from-cyan-500/20 to-blue-500/20 text-sky-600",
  },
];

function KabanioLogo() {
  return (
    <svg
      viewBox="0 0 128 128"
      className="h-9 w-9 shrink-0 rounded-xl shadow-sm"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="kabanio-logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#6366f1" />
          <stop offset="100%" stopColor="#a855f7" />
        </linearGradient>
      </defs>
      <rect width="128" height="128" rx="30" fill="url(#kabanio-logo-g)" />
      <path
        d="M36 42c10 0 20 4 28 10 8-6 18-10 28-10v48c-10 0-20 4-28 10-8-6-18-10-28-10V42z"
        fill="none"
        stroke="#ffffff"
        strokeWidth="8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M64 52v48"
        stroke="#ffffff"
        strokeWidth="8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function Home() {
  return (
    <div className="relative flex min-h-screen flex-col">
      {/* Top Bar */}
      <header className="glass-nav sticky top-0 z-30">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-[var(--text-primary)]"
          >
            <KabanioLogo />
            <span>Kabanio</span>
          </Link>

          <nav className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/login"
              className="rounded-xl px-3.5 py-2 text-sm font-medium text-[var(--text-secondary)] transition hover:bg-white/40 hover:text-[var(--text-primary)]"
            >
              Đăng nhập
            </Link>
            <Link
              href="/projects"
              className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-indigo-500/25 transition hover:brightness-110"
            >
              Vào dự án
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-12 px-4 py-10 sm:gap-16 sm:px-6 sm:py-16">
        {/* Hero Section */}
        <section className="glass-surface relative overflow-hidden rounded-3xl px-5 py-10 text-center sm:px-12 sm:py-16">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 h-56 w-72 -translate-x-1/2 rounded-full bg-gradient-to-r from-indigo-400/25 via-sky-400/25 to-fuchsia-400/25 blur-3xl"
          />

          <div className="relative mx-auto flex max-w-3xl flex-col items-center">
            <span className="glass-surface inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-indigo-700 sm:text-sm">
              ✨ 100% Miễn phí cho Sinh viên • Chuẩn PWA
            </span>

            <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-5xl sm:leading-[1.15]">
              Quản lý Đồ án Nhóm &amp;{" "}
              <span className="bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600 bg-clip-text text-transparent">
                Trợ lý AI thế hệ mới
              </span>
            </h1>

            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)] sm:text-lg">
              Không gian làm việc{" "}
              <strong className="font-semibold text-[var(--text-primary)]">
                Liquid Glass UI
              </strong>{" "}
              siêu mượt với bảng{" "}
              <strong className="font-semibold text-[var(--text-primary)]">
                Kanban kéo-thả
              </strong>
              ,{" "}
              <strong className="font-semibold text-[var(--text-primary)]">
                Linh vật AI riêng
              </strong>{" "}
              nhắc hạn mỗi ngày và bộ công cụ{" "}
              <strong className="font-semibold text-[var(--text-primary)]">
                Chống gánh team
              </strong>{" "}
              minh bạch từng đóng góp.
            </p>

            <div className="mt-7 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
              <Link
                href="/login"
                className="inline-flex w-full items-center justify-center rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:brightness-110 sm:w-auto sm:text-base"
              >
                Bắt đầu miễn phí →
              </Link>
              <Link
                href="/projects"
                className="glass-surface inline-flex w-full items-center justify-center rounded-2xl px-6 py-3.5 text-sm font-semibold text-[var(--text-primary)] transition hover:brightness-105 sm:w-auto sm:text-base"
              >
                Mở dự án của tôi
              </Link>
            </div>
          </div>
        </section>

        {/* 6-Card Bento Grid */}
        <section aria-labelledby="features-heading" className="space-y-6">
          <div className="text-center">
            <h2
              id="features-heading"
              className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
            >
              Mọi thứ nhóm đồ án cần, gói gọn trong một chạm
            </h2>
            <p className="mt-1.5 text-sm text-[var(--text-muted)]">
              Thiết kế tối ưu cho tốc độ trên cả điện thoại lẫn laptop.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((item) => (
              <article
                key={item.title}
                className="glass-surface flex flex-col justify-between rounded-2xl p-5 transition duration-200 hover:-translate-y-0.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br text-lg ${item.accent}`}
                    >
                      {item.icon}
                    </span>
                    <span className="rounded-full bg-white/45 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      {item.tag}
                    </span>
                  </div>

                  <h3 className="mt-4 text-base font-bold text-[var(--text-primary)]">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {item.description}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>
      </main>

      {/* Compact Footer */}
      <footer className="border-t border-[var(--surface-border)] py-5 text-center text-xs text-[var(--text-muted)] sm:text-sm">
        Kabanio v4.2 — Dành cho sinh viên làm đồ án nhóm.
      </footer>
    </div>
  );
}
