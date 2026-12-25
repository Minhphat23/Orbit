"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import AuthGuard from "@/components/AuthGuard";
import { CommandPalette } from "@/components/CommandPalette";
import { FloatingChatBubbles } from "@/components/FloatingChatBubbles";
import { InspectorMode } from "@/components/InspectorMode";
import LogoutButton from "@/components/LogoutButton";
import MascotWidget from "@/components/MascotWidget";
import { Navbar } from "@/components/Navbar";
import { useTheme } from "@/components/ThemeProvider";
import { getDisplayName } from "@/lib/profile";

function MobileBottomNav() {
  const pathname = usePathname();
  const isChat = pathname?.startsWith("/projects/chat");
  const isLocket = pathname?.startsWith("/projects/locket");
  const isSettings = pathname?.startsWith("/projects/settings");
  const isMyTasks = pathname?.startsWith("/projects/my-tasks");
  const isProjects = !isChat && !isLocket && !isSettings && !isMyTasks;

  return (
    <nav
      aria-label="Điều hướng di động"
      className="glass-nav no-print fixed inset-x-2 bottom-3 z-30 flex items-center justify-around gap-1 rounded-2xl border border-white/60 px-1.5 py-1.5 sm:hidden"
    >
      <Link
        href="/projects/chat"
        className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition ${
          isChat
            ? "bg-indigo-600 text-white shadow-sm"
            : "text-gray-700 hover:bg-white/50"
        }`}
      >
        <span>💬</span>
        <span>Chat</span>
      </Link>
      <Link
        href="/projects/locket"
        className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition ${
          isLocket
            ? "bg-indigo-600 text-white shadow-sm"
            : "text-gray-700 hover:bg-white/50"
        }`}
      >
        <span>📸</span>
        <span>Locket</span>
      </Link>
      <Link
        href="/projects"
        className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition ${
          isProjects
            ? "bg-indigo-600 text-white shadow-sm"
            : "text-gray-700 hover:bg-white/50"
        }`}
      >
        <span>📋</span>
        <span>Kabanio</span>
      </Link>
      <Link
        href="/projects/my-tasks"
        className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition ${
          isMyTasks
            ? "bg-indigo-600 text-white shadow-sm"
            : "text-gray-700 hover:bg-white/50"
        }`}
      >
        <span>✅</span>
        <span>Việc</span>
      </Link>
      <Link
        href="/projects/settings"
        className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition ${
          isSettings
            ? "bg-indigo-600 text-white shadow-sm"
            : "text-gray-700 hover:bg-white/50"
        }`}
      >
        <span>🎨</span>
        <span>Cài đặt</span>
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
        <FloatingChatBubbles />
        <MobileBottomNav />
      </Suspense>
    </AuthGuard>
  );
}
