"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AuthGuard } from "@/components/AuthGuard";
import { Avatar } from "@/components/Avatar";
import {
  CallModal,
  type IncomingCallPayload,
} from "@/components/CallModal";
import { FloatingChatBubbles } from "@/components/FloatingChatBubbles";
import { OrbitLogo } from "@/components/OrbitLogo";
import { PinLockOverlay } from "@/components/PinLockOverlay";
import { useOrbit } from "@/components/ThemeProvider";
import {
  UNREAD_UPDATED_EVENT,
  isConversationUnread,
  listMyConversations,
} from "@/lib/chat";
import { attachNativeFcmBridge } from "@/lib/fcm";
import { registerOrbitServiceWorker } from "@/lib/notifications";
import { getDisplayName } from "@/lib/profile";
import { supabase } from "@/lib/supabase";

const NAV_ITEMS = [
  {
    href: "/chat",
    label: "Đoạn chat",
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
      </svg>
    ),
  },
  {
    href: "/people",
    label: "Mọi người",
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
  },
  {
    href: "/settings",
    label: "Cài đặt",
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    ),
  },
];

function OrbitShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { userId, profile, userEmail, resolvedTheme, toggleTheme } = useOrbit();
  const displayName = getDisplayName(profile, userEmail);

  const [unreadCount, setUnreadCount] = useState(0);
  const [globalIncomingCall, setGlobalIncomingCall] =
    useState<IncomingCallPayload | null>(null);

  useEffect(() => {
    void registerOrbitServiceWorker();
  }, []);

  // Sync Android APK native FCM token into Supabase push_tokens
  useEffect(() => {
    if (!userId) return;
    return attachNativeFcmBridge(userId);
  }, [userId]);

  // Global Unread Counter (Messenger/Zalo style badge on Đoạn chat tab)
  useEffect(() => {
    if (!userId) return;
    let active = true;

    const refreshUnread = async () => {
      try {
        const list = await listMyConversations(userId);
        if (!active) return;
        const count = list.filter((c) => isConversationUnread(c, userId)).length;
        setUnreadCount(count);
      } catch {
        // ignore transient errors
      }
    };

    const rafId = requestAnimationFrame(() => void refreshUnread());
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") void refreshUnread();
    }, 8000);
    const onUnreadEvt = () => void refreshUnread();

    window.addEventListener(UNREAD_UPDATED_EVENT, onUnreadEvt);
    window.addEventListener("focus", onUnreadEvt);
    return () => {
      active = false;
      cancelAnimationFrame(rafId);
      clearInterval(interval);
      window.removeEventListener(UNREAD_UPDATED_EVENT, onUnreadEvt);
      window.removeEventListener("focus", onUnreadEvt);
    };
  }, [userId, pathname]);

  // Global Incoming Call Listener (instant ring < 100ms regardless of current screen!)
  useEffect(() => {
    if (!userId) return;
    const ch = supabase
      .channel(`orbit_user_ring_${userId}`, {
        config: { broadcast: { self: false } },
      })
      .on("broadcast", { event: "call_offer" }, (msg) => {
        const data = msg.payload as IncomingCallPayload | undefined;
        if (!data || data.callerId === userId || !data.offer) return;
        setGlobalIncomingCall((prev) =>
          prev && prev.callId === data.callId ? prev : data
        );
      })
      .on("broadcast", { event: "call_end" }, (msg) => {
        const data = msg.payload as { callId?: string } | undefined;
        setGlobalIncomingCall((prev) => {
          if (!prev) return null;
          if (!data?.callId || data.callId === prev.callId) return null;
          return prev;
        });
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(ch);
    };
  }, [userId]);

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-page text-ink">
      <PinLockOverlay />

      {/* Global Incoming Call Overlay */}
      {userId && globalIncomingCall && (
        <CallModal
          open
          mode={globalIncomingCall.mode || "audio"}
          direction="incoming"
          conversationId={globalIncomingCall.conversationId}
          peerUserId={globalIncomingCall.callerId}
          peerName={globalIncomingCall.callerName || "Người dùng Orbit"}
          peerAvatar={globalIncomingCall.callerAvatar}
          myUserId={userId}
          myName={displayName}
          myAvatar={profile?.avatar_url}
          incomingOffer={globalIncomingCall}
          onClose={() => setGlobalIncomingCall(null)}
        />
      )}

      {/* Desktop Left Navigation Rail */}
      <aside className="hidden w-[72px] shrink-0 flex-col items-center justify-between border-r border-line bg-surface py-4 md:flex">
        <div className="flex flex-col items-center gap-5">
          <Link href="/chat" title="Orbit" className="transition hover:opacity-90">
            <OrbitLogo size={36} />
          </Link>

          <nav className="flex flex-col items-center gap-2" aria-label="Điều hướng chính">
            {NAV_ITEMS.map((item) => {
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              const showBadge = item.href === "/chat" && unreadCount > 0;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={item.label}
                  className={`relative flex h-11 w-11 items-center justify-center rounded-2xl transition ${
                    active
                      ? "bg-cobalt text-white"
                      : "text-muted hover:bg-bubble-in hover:text-ink"
                  }`}
                >
                  {item.icon}
                  {showBadge && (
                    <span className="absolute -top-1 -right-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-cobalt px-1 text-[10px] font-bold text-white ring-2 ring-surface">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={toggleTheme}
            title={
              resolvedTheme === "dark"
                ? "Chuyển sang Chế độ Sáng"
                : "Chuyển sang Chế độ Tối"
            }
            className="flex h-10 w-10 items-center justify-center rounded-2xl border border-line bg-page text-muted transition hover:text-ink"
          >
            {resolvedTheme === "dark" ? (
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
              </svg>
            ) : (
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
              </svg>
            )}
          </button>

          <Link href="/settings" title={displayName}>
            <Avatar src={profile?.avatar_url} name={displayName} size="sm" online />
          </Link>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
        {children}
      </div>

      {/* Draggable Floating Chat Head */}
      <FloatingChatBubbles />

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Điều hướng di động"
        className="porcelain-glass fixed inset-x-0 bottom-0 z-20 flex h-[calc(4rem+env(safe-area-inset-bottom))] items-start justify-around border-t border-line px-2 pt-1.5 pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const active =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          const showBadge = item.href === "/chat" && unreadCount > 0;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`relative flex min-w-[76px] flex-col items-center justify-center gap-0.5 rounded-2xl px-3 py-1.5 text-[11px] font-medium transition ${
                active ? "bg-cobalt-tint text-cobalt" : "text-muted"
              }`}
            >
              <div className="relative">
                {item.icon}
                {showBadge && (
                  <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-cobalt px-1 text-[9px] font-bold text-white">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </div>
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <Suspense
        fallback={
          <div className="flex h-screen items-center justify-center bg-page text-sm text-muted">
            Đang tải Orbit...
          </div>
        }
      >
        <OrbitShell>{children}</OrbitShell>
      </Suspense>
    </AuthGuard>
  );
}
