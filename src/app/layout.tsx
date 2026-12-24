import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { DesktopEffects } from "@/components/DesktopEffects";
import { ThemeProvider } from "@/components/ThemeProvider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Kabanio — Quản lý dự án & đồ án nhóm",
  description:
    "Ứng dụng quản lý công việc, tiến độ đồ án nhóm, tương tác realtime và AI chia việc cho sinh viên.",
  manifest: "/manifest.json",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="vi"
      data-theme="liquid-glass"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider>
          <DesktopEffects />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
