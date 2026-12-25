"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import AuthGuard from "@/components/AuthGuard";
import { CommandPalette } from "@/components/CommandPalette";
import { InspectorMode } from "@/components/InspectorMode";
import LogoutButton from "@/components/LogoutButton";
import MascotWidget from "@/components/MascotWidget";
import { Navbar } from "@/components/Navbar";
import { useTheme } from "@/components/ThemeProvider";
import { getDisplayName } from "@/lib/profile";

function MobileBottomNav() {
  const pathname = usePathname();
  const isSettings = pathname?.startsWith("/projects/settings");
  const isMyTasks = pathname?.startsWith("/projects/my-tasks");
  const isProjects = !isSettings && !isMyTasks;

  return (
    <nav
      aria-label="Điều hướng di động"
      className="glass-nav no-print fixed inset-x-3 bottom-3 z-30 flex items-center justify-around gap-1 rounded-2xl border border-white/60 px-2 py-2 sm:hidden"
    >
      <Link
        href="/projects"
        className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-xs font-semibold transition ${
          isProjects
            ? "bg-indigo-600 text-white shadow-sm"
            : "text-gray-700 hover:bg-white/50"
        }`}
      >
        <span>📁</span>
        <span>Dự án</span>
      </Link>
      <Link
        href="/projects/my-tasks"
        className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-xs font-semibold transition ${
          isMyTasks
            ? "bg-indigo-600 text-white shadow-sm"
            : "text-gray-700 hover:bg-white/50"
        }`}
      >
        <span>✅</span>
        <span>Việc của tôi</span>
      </Link>
      <Link
        href="/projects/settings"
        className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-xs font-semibold transition ${
          isSettings
            ? "bg-indigo-600 text-white shadow-sm"
            : "text-gray-700 hover:bg-white/50"
        }`}
      >
        <span>🎨</span>
        <span>Cá nhân hóa</span>
      </Link>
    </nav>
  );
}

export default function ProjectsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { userEmail, profile, theme, setTheme } = useTheme();

  return (
    <AuthGuard>
      <Navbar
        userEmail={userEmail}
        displayName={getDisplayName(profile, userEmail)}
        avatarUrl={profile?.avatar_url ?? null}
        xp={profile?.xp ?? 0}
        streakDays={profile?.streak_days ?? 0}
        theme={theme}
        onThemeChange={(next) => void setTheme(next)}
        rightSlot={<LogoutButton />}
      />
      <div className="flex-1 pb-24 sm:pb-10">{children}</div>
      <CommandPalette />
      <InspectorMode />
      <MascotWidget />
      <Suspense fallback={null}>
        <MobileBottomNav />
      </Suspense>
    </AuthGuard>
  );
}
