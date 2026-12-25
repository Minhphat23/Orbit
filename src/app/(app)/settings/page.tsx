"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Avatar } from "@/components/Avatar";
import { useOrbit } from "@/components/ThemeProvider";
import { uploadOrbitImage } from "@/lib/media";
import { getDisplayName, saveMyProfile } from "@/lib/profile";
import { getRecentAccounts, saveRecentAccount } from "@/lib/recentAccounts";
import { isSoundMuted, playClickSound, setSoundMuted } from "@/lib/sounds";
import { supabase } from "@/lib/supabase";

export default function SettingsPage() {
  const router = useRouter();
  const { userId, userEmail, profile, setProfile, theme, setTheme } = useOrbit();

  const [usernameDraft, setUsernameDraft] = useState<string | null>(null);
  const [avatarDraft, setAvatarDraft] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [soundMuted, setSoundMutedState] = useState(() => isSoundMuted());
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const username =
    usernameDraft ?? profile?.username ?? (userEmail?.split("@")[0] || "");
  const avatarUrl = avatarDraft ?? profile?.avatar_url ?? "";
  const displayName = getDisplayName({ username, email: userEmail });

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !userId) return;
    setUploading(true);
    setBanner(null);
    try {
      const url = await uploadOrbitImage(userId, "avatars", file);
      setAvatarDraft(url);
      setBanner({
        type: "success",
        text: "Đã tải ảnh đại diện lên. Bấm Lưu thay đổi để áp dụng.",
      });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Không thể tải ảnh lên.",
      });
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return;
    setSaving(true);
    setBanner(null);
    try {
      const saved = await saveMyProfile(userId, {
        username,
        avatar_url: avatarUrl || "",
      });
      setProfile(saved);
      if (userEmail) {
        const existingProvider =
          getRecentAccounts().find((a) => a.email === userEmail)?.provider ??
          "email";
        saveRecentAccount({
          id: userId,
          email: userEmail,
          username: getDisplayName(saved, userEmail),
          avatar_url: saved.avatar_url || null,
          provider: existingProvider,
        });
      }
      setUsernameDraft(null);
      setAvatarDraft(null);
      setBanner({ type: "success", text: "Đã lưu hồ sơ cá nhân." });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Không thể lưu hồ sơ.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSound = () => {
    const next = !soundMuted;
    setSoundMuted(next);
    setSoundMutedState(next);
    if (!next) playClickSound();
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.replace("/login");
  };

  if (!userId) return null;

  return (
    <main className="h-full w-full overflow-y-auto bg-page px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-2xl space-y-6">
        <header>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Cài đặt
          </h1>
          <p className="text-xs text-muted">
            Quản lý hồ sơ, giao diện Porcelain &amp; Cobalt và tùy chọn âm
            thanh.
          </p>
        </header>

        {banner && (
          <div
            role="status"
            className="rounded-2xl border px-4 py-3 text-xs font-medium"
            style={
              banner.type === "success"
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
            {banner.text}
          </div>
        )}

        {/* Profile Card */}
        <section className="rounded-3xl border border-line bg-surface p-5 sm:p-6">
          <h2 className="text-sm font-semibold text-ink">Hồ sơ cá nhân</h2>
          <form onSubmit={handleSave} className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center gap-4">
              <Avatar src={avatarUrl} name={displayName} size="xl" online />
              <div className="space-y-1.5">
                <p className="text-sm font-semibold text-ink">{displayName}</p>
                <p className="text-xs text-muted">{userEmail}</p>
                <label className="inline-block cursor-pointer rounded-full border border-line bg-page px-3.5 py-1.5 text-xs font-semibold text-cobalt transition hover:bg-cobalt-tint">
                  {uploading ? "Đang tải..." : "Đổi ảnh đại diện"}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarChange}
                    disabled={uploading}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div>
              <label
                htmlFor="orbit-username"
                className="mb-1 block text-xs font-medium text-muted"
              >
                Tên hiển thị
              </label>
              <input
                id="orbit-username"
                type="text"
                value={username}
                onChange={(e) => setUsernameDraft(e.target.value)}
                placeholder="Nhập tên của bạn..."
                className="w-full rounded-xl border border-line bg-page px-3.5 py-2.5 text-sm text-ink outline-none focus:border-cobalt"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-cobalt px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-cobalt-hover disabled:opacity-60"
            >
              {saving ? "Đang lưu..." : "Lưu thay đổi"}
            </button>
          </form>
        </section>

        {/* Appearance Card */}
        <section className="rounded-3xl border border-line bg-surface p-5 sm:p-6">
          <h2 className="text-sm font-semibold text-ink">
            Giao diện (Porcelain &amp; Cobalt)
          </h2>
          <p className="mt-1 text-xs text-muted">
            Chọn chế độ Sáng sứ trắng mặc định hoặc Chế độ Tối dịu mắt.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setTheme("light")}
              className={`flex flex-col items-start gap-2 rounded-2xl border p-4 text-left transition ${
                theme === "light"
                  ? "border-cobalt bg-cobalt-tint"
                  : "border-line bg-page hover:border-cobalt/40"
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span className="h-4 w-4 rounded-full border border-[#E2E8F0] bg-[#FFFFFF]" />
                <span className="h-4 w-4 rounded-full bg-[#0A49B5]" />
              </div>
              <div>
                <p className="text-xs font-semibold text-ink">
                  Light Mode (Porcelain)
                </p>
                <p className="text-[11px] text-muted">Sứ trắng &amp; men xanh</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setTheme("dark")}
              className={`flex flex-col items-start gap-2 rounded-2xl border p-4 text-left transition ${
                theme === "dark"
                  ? "border-cobalt bg-cobalt-tint"
                  : "border-line bg-page hover:border-cobalt/40"
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span className="h-4 w-4 rounded-full border border-[#233552] bg-[#0B1320]" />
                <span className="h-4 w-4 rounded-full bg-[#2B6CE6]" />
              </div>
              <div>
                <p className="text-xs font-semibold text-ink">
                  Dark Mode (Deep Cobalt)
                </p>
                <p className="text-[11px] text-muted">Nền tối dịu mắt</p>
              </div>
            </button>
          </div>
        </section>

        {/* Preferences & Account */}
        <section className="rounded-3xl border border-line bg-surface p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Âm thanh tin nhắn
              </h2>
              <p className="text-xs text-muted">
                Phát âm thanh nhẹ khi gửi hoặc nhận tin nhắn mới.
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleSound}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                !soundMuted
                  ? "bg-cobalt text-white"
                  : "border border-line bg-page text-muted"
              }`}
            >
              {soundMuted ? "Đang tắt" : "Đang bật"}
            </button>
          </div>

          <div className="my-5 h-px bg-line" />

          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-ink">Tài khoản</h2>
              <p className="text-xs text-muted">
                Đăng xuất khỏi thiết bị hiện tại.
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-full border px-4 py-1.5 text-xs font-semibold transition"
              style={{
                borderColor: "var(--danger)",
                color: "var(--danger)",
                backgroundColor: "var(--danger-bg)",
              }}
            >
              Đăng xuất
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
