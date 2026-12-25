"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { OrbitLogo } from "@/components/OrbitLogo";
import { useOrbit } from "@/components/ThemeProvider";

export default function HomePage() {
  const router = useRouter();
  const { authReady, userId } = useOrbit();

  useEffect(() => {
    if (!authReady) return;
    router.replace(userId ? "/chat" : "/login");
  }, [authReady, userId, router]);

  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-3 bg-page px-4 text-ink">
      <OrbitLogo size={52} />
      <p className="text-sm font-medium text-muted">Đang mở Orbit...</p>
    </main>
  );
}
