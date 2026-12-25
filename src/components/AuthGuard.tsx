"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useOrbit } from "@/components/ThemeProvider";
import { OrbitLogo } from "@/components/OrbitLogo";

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { authReady, userId } = useOrbit();

  useEffect(() => {
    if (authReady && !userId) {
      router.replace("/login");
    }
  }, [authReady, userId, router]);

  if (!authReady || !userId) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-page px-4">
        <OrbitLogo size={44} />
        <p className="text-sm font-medium text-muted">Đang kết nối Orbit...</p>
      </div>
    );
  }

  return <>{children}</>;
}
