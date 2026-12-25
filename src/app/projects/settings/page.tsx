"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import { INSPECTOR_TOGGLE_EVENT } from "@/components/InspectorMode";
import LogoutButton from "@/components/LogoutButton";
import { useTheme } from "@/components/ThemeProvider";
import { isSoundMuted, playClick, setSoundMuted } from "@/lib/sounds";
import {
  DEFAULT_PREFS,
  MASCOT_PRESETS,
  MASCOT_TONES,
  THEME_OPTIONS,
  getDisplayName,
  saveMyPreferences,
  saveMyProfile,
  uploadUserImage,
} from "@/lib/profile";
import {
  WALLPAPER_EVENT,
  clearWallpaper,
  compressWallpaperFile,
  getSavedWallpaper,
  saveWallpaper,
} from "@/lib/v5";
import type { MascotTone, ThemeId } from "@/types/database";

type BannerState = {
  type: "loading" | "success" | "error";
  text: string;
} | null;

export default function ProjectSettingsPage() {
  const {
    userId,
    userEmail,
    theme,
    setTheme,
    profile,
    setProfile,
    prefs,
    setPrefs,
  } = useTheme();

  // Draft overrides stay null until edited so async profile/prefs hydrate cleanly
  const [usernameDraft, setUsernameDraft] = useState<string | null>(null);
  const [avatarDraft, setAvatarDraft] = useState<string | null>(null);
  const [mascotIdDraft, setMascotIdDraft] = useState<string | null>(null);
  const [mascotNameDraft, setMascotNameDraft] = useState<string | null>(null);
  const [mascotToneDraft, setMascotToneDraft] = useState<MascotTone | null>(null);
  const [mascotImageDraft, setMascotImageDraft] = useState<string | null>(null);

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingMascot, setUploadingMascot] = useState(false);
  const [savingMascot, setSavingMascot] = useState(false);
  const [wallpaper, setWallpaper] = useState(() => getSavedWallpaper());
  const [uploadingWallpaper, setUploadingWallpaper] = useState(false);
  const [soundMuted, setSoundMutedState] = useState(() => isSoundMuted());
  const [banner, setBanner] = useState<BannerState>(null);

  const toggleSound = () => {
    const next = !soundMuted;
    setSoundMuted(next);
    setSoundMutedState(next);
    if (!next) playClick();
  };

  useEffect(() => {
    const syncWallpaper = () => setWallpaper(getSavedWallpaper());
    window.addEventListener(WALLPAPER_EVENT, syncWallpaper);
    return () => window.removeEventListener(WALLPAPER_EVENT, syncWallpaper);
  }, []);

  const username =
    usernameDraft ??
    profile?.username ??
    (userEmail ? userEmail.split("@")[0] : "");
  const avatarUrl = avatarDraft ?? profile?.avatar_url ?? "";
  const mascotId = mascotIdDraft ?? prefs?.ai_mascot ?? DEFAULT_PREFS.ai_mascot;
  const mascotName =
    mascotNameDraft ?? prefs?.ai_mascot_name ?? DEFAULT_PREFS.ai_mascot_name;
  const mascotTone =
    mascotToneDraft ?? prefs?.ai_mascot_tone ?? DEFAULT_PREFS.ai_mascot_tone;
  const mascotImage =
    mascotImageDraft ?? prefs?.ai_mascot_image ?? DEFAULT_PREFS.ai_mascot_image;

  const displayName = getDisplayName({ username }, userEmail);
  const initialLetter = displayName.charAt(0).toUpperCase() || "S";
  const selectedPreset =
    MASCOT_PRESETS.find((item) => item.id === mascotId) ?? MASCOT_PRESETS[0];
  const selectedTone =
    MASCOT_TONES.find((item) => item.id === mascotTone) ?? MASCOT_TONES[0];

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !userId) return;

    setUploadingAvatar(true);
    setBanner({ type: "loading", text: "Đang tải ảnh đại diện lên..." });
    try {
      const publicUrl = await uploadUserImage(userId, file, "avatar");
      setAvatarDraft(publicUrl);
      setBanner({
        type: "success",
        text: "Đã tải ảnh đại diện lên! Nhấn \"Lưu hồ sơ\" để áp dụng.",
      });
    } catch (err) {
      setBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Không thể tải ảnh đại diện lên.",
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!userId) return;

    setSavingProfile(true);
    setBanner({ type: "loading", text: "Đang lưu hồ sơ cá nhân..." });
    try {
      const saved = await saveMyProfile(userId, {
        username,
        avatar_url: avatarUrl,
      });
      setProfile(saved);
      setUsernameDraft(null);
      setAvatarDraft(null);
      setBanner({ type: "success", text: "Đã lưu hồ sơ cá nhân thành công." });
    } catch (err) {
      setBanner({
        type: "error",
        text:
          err instanceof Error ? err.message : "Không thể lưu hồ sơ cá nhân.",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSelectTheme = async (nextTheme: ThemeId) => {
    setBanner({ type: "loading", text: "Đang áp dụng giao diện mới..." });
    try {
      await setTheme(nextTheme);
      const chosen = THEME_OPTIONS.find((item) => item.id === nextTheme);
      setBanner({
        type: "success",
        text: `Đã chuyển sang giao diện ${chosen?.name ?? nextTheme}.`,
      });
    } catch (err) {
      setBanner({
        type: "error",
        text:
          err instanceof Error ? err.message : "Không thể đổi giao diện.",
      });
    }
  };

  const handleMascotUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !userId) return;

    setUploadingMascot(true);
    setBanner({ type: "loading", text: "Đang tải ảnh linh vật lên..." });
    try {
      const publicUrl = await uploadUserImage(userId, file, "mascot");
      setMascotImageDraft(publicUrl);
      setBanner({
        type: "success",
        text: "Đã tải ảnh linh vật lên! Nhấn \"Lưu linh vật AI\" để hoàn tất.",
      });
    } catch (err) {
      setBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Không thể tải ảnh linh vật lên.",
      });
    } finally {
      setUploadingMascot(false);
    }
  };

  const handleSaveMascot = async (e: FormEvent) => {
    e.preventDefault();
    if (!userId) return;

    setSavingMascot(true);
    setBanner({ type: "loading", text: "Đang lưu cài đặt linh vật AI..." });
    try {
      const saved = await saveMyPreferences(userId, {
        theme,
        ai_mascot: mascotId,
        ai_mascot_name: mascotName.trim() || DEFAULT_PREFS.ai_mascot_name,
        ai_mascot_tone: mascotTone,
        ai_mascot_image: mascotImage.trim(),
      });
      setPrefs(saved);
      setMascotIdDraft(null);
      setMascotNameDraft(null);
      setMascotToneDraft(null);
      setMascotImageDraft(null);
      setBanner({
        type: "success",
        text: "Đã lưu linh vật AI riêng của bạn!",
      });
    } catch (err) {
      setBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Không thể lưu cài đặt linh vật AI.",
      });
    } finally {
      setSavingMascot(false);
    }
  };

  const handleWallpaperUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploadingWallpaper(true);
    setBanner({ type: "loading", text: "Đang xử lý và nén ảnh nền..." });
    try {
      const dataUrl = await compressWallpaperFile(file);
      saveWallpaper(dataUrl, wallpaper.blurPx);
      setWallpaper((prev) => ({ ...prev, dataUrl }));
      setBanner({
        type: "success",
        text: "Đã cập nhật ảnh nền Liquid Glass cá nhân!",
      });
    } catch (err) {
      setBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Không thể lưu ảnh nền cá nhân.",
      });
    } finally {
      setUploadingWallpaper(false);
    }
  };

  const handleWallpaperBlurChange = (nextBlur: number) => {
    const clamped = Math.max(0, Math.min(24, nextBlur));
    if (!wallpaper.dataUrl) {
      setWallpaper((prev) => ({ ...prev, blurPx: clamped }));
      return;
    }
    try {
      saveWallpaper(wallpaper.dataUrl, clamped);
      setWallpaper((prev) => ({ ...prev, blurPx: clamped }));
    } catch (err) {
      setBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Không thể cập nhật độ mờ ảnh nền.",
      });
    }
  };

  const handleClearWallpaper = () => {
    clearWallpaper();
    setWallpaper((prev) => ({ ...prev, dataUrl: "" }));
    setBanner({
      type: "success",
      text: "Đã xóa ảnh nền cá nhân và khôi phục nền mặc định.",
    });
  };

  if (!userId) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="glass-surface rounded-2xl p-6 text-sm text-slate-600">
          Đang tải cài đặt tài khoản...
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Cài đặt cá nhân
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Tùy chỉnh hồ sơ, giao diện và linh vật AI đồng hành cùng bạn.
          </p>
        </div>
        <Link
          href="/projects/chat"
          className="glass-surface inline-flex items-center rounded-xl px-4 py-2 text-sm font-medium text-slate-700 transition hover:opacity-90"
        >
          ← Về đoạn chat
        </Link>
      </div>

      {/* Quick Menu (Messenger-style Menu for mobile & desktop) */}
      <section className="glass-surface rounded-2xl p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Menu nhanh</h2>
          <LogoutButton className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-100" />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Link
            href="/projects/my-tasks"
            className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/70 px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-indigo-50 hover:text-indigo-700"
          >
            <span>✅</span>
            <span className="truncate">Việc của tôi</span>
          </Link>
          <Link
            href="/projects/friends"
            className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/70 px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-indigo-50 hover:text-indigo-700"
          >
            <span>👥</span>
            <span className="truncate">Bạn bè</span>
          </Link>
          <button
            type="button"
            onClick={toggleSound}
            className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/70 px-3 py-2.5 text-left text-xs font-semibold text-slate-700 transition hover:bg-indigo-50 hover:text-indigo-700"
          >
            <span>{soundMuted ? "🔇" : "🔊"}</span>
            <span className="truncate">
              {soundMuted ? "Âm thanh: Tắt" : "Âm thanh: Bật"}
            </span>
          </button>
          <button
            type="button"
            onClick={() =>
              window.dispatchEvent(new CustomEvent(INSPECTOR_TOGGLE_EVENT))
            }
            className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/70 px-3 py-2.5 text-left text-xs font-semibold text-slate-700 transition hover:bg-indigo-50 hover:text-indigo-700"
          >
            <span>🔍</span>
            <span className="truncate">Soi hướng dẫn</span>
          </button>
        </div>
      </section>

      {banner && (
        <div
          role="status"
          className={`rounded-2xl border px-4 py-3 text-sm font-medium ${
            banner.type === "error"
              ? "border-rose-300 bg-rose-50/90 text-rose-700"
              : banner.type === "success"
                ? "border-emerald-300 bg-emerald-50/90 text-emerald-700"
                : "border-indigo-300 bg-indigo-50/90 text-indigo-700"
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Section A: Hồ sơ cá nhân */}
      <section className="glass-surface rounded-2xl p-6">
        <h2 className="text-lg font-semibold text-slate-900">
          Hồ sơ cá nhân
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Tên hiển thị và ảnh đại diện xuất hiện trong các dự án của bạn.
        </p>

        <form onSubmit={handleSaveProfile} className="mt-5 space-y-5">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/70 bg-indigo-600 text-2xl font-bold text-white shadow-sm">
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt={displayName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span>{initialLetter}</span>
              )}
            </div>

            <div className="space-y-2">
              <label className="inline-flex cursor-pointer items-center rounded-xl border border-slate-300 bg-white/70 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-white">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarUpload}
                  disabled={uploadingAvatar || savingProfile}
                  className="sr-only"
                />
                {uploadingAvatar ? "Đang tải ảnh..." : "Tải ảnh avatar (≤ 2MB)"}
              </label>
              <p className="text-xs text-slate-500">
                Hỗ trợ PNG, JPG, WebP, GIF tối đa 2MB.
              </p>
            </div>
          </div>

          <div>
            <label
              htmlFor="settings-username"
              className="block text-sm font-medium text-slate-700"
            >
              Tên hiển thị (Username)
            </label>
            <input
              id="settings-username"
              type="text"
              value={username}
              onChange={(e) => setUsernameDraft(e.target.value)}
              placeholder="Ví dụ: Minh Anh"
              maxLength={50}
              className="mt-1.5 w-full max-w-md rounded-xl border border-slate-300 bg-white/80 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingProfile || uploadingAvatar}
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {savingProfile ? "Đang lưu..." : "Lưu hồ sơ"}
            </button>
          </div>
        </form>
      </section>

      {/* Section B: Giao diện (Theme) */}
      <section className="glass-surface rounded-2xl p-6">
        <h2 className="text-lg font-semibold text-slate-900">
          Giao diện (Theme)
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Chọn phong cách hiển thị bạn thích — thay đổi có hiệu lực ngay lập tức.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {THEME_OPTIONS.map((option) => {
            const active = theme === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => void handleSelectTheme(option.id)}
                className={`flex flex-col rounded-2xl border p-4 text-left transition ${
                  active
                    ? "border-indigo-500 bg-white/75 ring-2 ring-indigo-500"
                    : "border-slate-200/80 bg-white/45 hover:border-indigo-300 hover:bg-white/65"
                }`}
              >
                <div
                  className="h-16 w-full rounded-xl border border-white/60 shadow-inner"
                  style={{ background: option.preview }}
                />
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    {option.name}
                  </span>
                  {active && (
                    <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                      Đang dùng
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {option.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section: Ảnh nền Liquid Glass cá nhân */}
      <section className="glass-surface rounded-2xl p-6">
        <h2 className="text-lg font-semibold text-slate-900">
          🖼️ Ảnh nền Liquid Glass cá nhân (lưu riêng trên máy này)
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Tải ảnh từ thiết bị để làm nền kính mờ cá nhân — được nén gọn và chỉ
          lưu cục bộ trên trình duyệt này.
        </p>

        <div className="mt-5 space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center rounded-xl border border-slate-300 bg-white/70 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-white">
              <input
                type="file"
                accept="image/*"
                onChange={handleWallpaperUpload}
                disabled={uploadingWallpaper}
                className="sr-only"
              />
              {uploadingWallpaper ? "Đang xử lý ảnh..." : "Chọn ảnh nền"}
            </label>

            {wallpaper.dataUrl && (
              <button
                type="button"
                onClick={handleClearWallpaper}
                disabled={uploadingWallpaper}
                className="rounded-xl border border-rose-200 bg-rose-50/80 px-3.5 py-2 text-sm font-medium text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Xóa ảnh nền
              </button>
            )}
          </div>

          {wallpaper.dataUrl ? (
            <div className="overflow-hidden rounded-2xl border border-white/60 bg-white/40 p-2">
              <div className="relative h-36 w-full overflow-hidden rounded-xl">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={wallpaper.dataUrl}
                  alt="Xem trước ảnh nền Liquid Glass"
                  className="h-full w-full object-cover transition"
                  style={{ filter: `blur(${wallpaper.blurPx}px)` }}
                />
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300/80 bg-white/35 px-4 py-5 text-center text-xs text-slate-500">
              Chưa có ảnh nền cá nhân — đang dùng hiệu ứng nền mặc định.
            </div>
          )}

          <div>
            <div className="flex items-center justify-between text-sm">
              <label
                htmlFor="settings-wallpaper-blur"
                className="font-medium text-slate-700"
              >
                Độ mờ ảnh nền
              </label>
              <span className="font-semibold text-indigo-700">
                {wallpaper.blurPx}px
              </span>
            </div>
            <input
              id="settings-wallpaper-blur"
              type="range"
              min={0}
              max={24}
              step={1}
              value={wallpaper.blurPx}
              onChange={(e) =>
                handleWallpaperBlurChange(Number(e.target.value))
              }
              className="mt-2 w-full accent-indigo-600"
            />
            <div className="mt-1 flex justify-between text-[11px] text-slate-500">
              <span>0px (Rõ nét)</span>
              <span>12px</span>
              <span>24px (Mờ sâu)</span>
            </div>
          </div>
        </div>
      </section>

      {/* Section C: Linh vật AI riêng */}
      <section className="glass-surface rounded-2xl p-6">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-lg font-semibold text-slate-900">
            Linh vật AI riêng
          </h2>
          <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
            Chỉ mình bạn thấy
          </span>
        </div>
        <p className="mt-1 text-sm text-slate-600">
          Chọn linh vật có sẵn hoặc tải ảnh riêng và chọn giọng điệu nhắc nhở.
        </p>

        <form onSubmit={handleSaveMascot} className="mt-5 space-y-6">
          <div>
            <p className="text-sm font-medium text-slate-700">
              Chọn linh vật mẫu
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-5">
              {MASCOT_PRESETS.map((preset) => {
                const selected = mascotId === preset.id && !mascotImage;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setMascotIdDraft(preset.id);
                      if (mascotImage) setMascotImageDraft("");
                    }}
                    className={`flex flex-col items-center rounded-2xl border p-3 text-center transition ${
                      selected
                        ? "border-indigo-500 bg-white/80 ring-2 ring-indigo-500"
                        : "border-slate-200/80 bg-white/45 hover:border-indigo-300"
                    }`}
                  >
                    <span className="text-3xl">{preset.emoji}</span>
                    <span className="mt-1.5 text-xs font-semibold text-slate-900">
                      {preset.label}
                    </span>
                    <span className="mt-0.5 text-[11px] leading-tight text-slate-500">
                      {preset.tagline}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center rounded-xl border border-slate-300 bg-white/70 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-white">
              <input
                type="file"
                accept="image/*"
                onChange={handleMascotUpload}
                disabled={uploadingMascot || savingMascot}
                className="sr-only"
              />
              {uploadingMascot
                ? "Đang tải ảnh..."
                : "Hoặc tải ảnh linh vật riêng (≤ 2MB)"}
            </label>

            {mascotImage && (
              <button
                type="button"
                onClick={() => setMascotImageDraft("")}
                className="rounded-xl border border-rose-200 bg-rose-50/80 px-3.5 py-2 text-sm font-medium text-rose-700 transition hover:bg-rose-100"
              >
                Xóa ảnh riêng
              </button>
            )}
          </div>

          <div>
            <label
              htmlFor="settings-mascot-name"
              className="block text-sm font-medium text-slate-700"
            >
              Tên linh vật
            </label>
            <input
              id="settings-mascot-name"
              type="text"
              value={mascotName}
              onChange={(e) => setMascotNameDraft(e.target.value)}
              placeholder="Ví dụ: Mochi"
              maxLength={40}
              className="mt-1.5 w-full max-w-md rounded-xl border border-slate-300 bg-white/80 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <p className="text-sm font-medium text-slate-700">
              Tính cách / Giọng điệu nhắc việc
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2.5">
              {MASCOT_TONES.map((tone) => {
                const selected = mascotTone === tone.id;
                return (
                  <button
                    key={tone.id}
                    type="button"
                    onClick={() => setMascotToneDraft(tone.id)}
                    className={`rounded-full border px-4 py-2 text-xs font-semibold transition ${
                      selected
                        ? "border-indigo-600 bg-indigo-600 text-white shadow-sm"
                        : "border-slate-300 bg-white/70 text-slate-700 hover:border-indigo-400"
                    }`}
                  >
                    {tone.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live speech-bubble preview */}
          <div className="rounded-2xl border border-white/60 bg-white/55 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Xem trước lời nhắn
            </p>
            <div className="mt-3 flex items-start gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/70 bg-indigo-500/10 text-2xl shadow-sm">
                {mascotImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={mascotImage}
                    alt={mascotName || selectedPreset.label}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span>{selectedPreset.emoji}</span>
                )}
              </div>
              <div className="rounded-2xl rounded-tl-sm border border-slate-200/70 bg-white/80 px-4 py-2.5 text-sm text-slate-800 shadow-sm">
                <p className="font-semibold text-indigo-700">
                  {mascotName.trim() || selectedPreset.label}
                </p>
                <p className="mt-0.5 leading-relaxed">
                  Chào {displayName}! {selectedTone.sample}
                </p>
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingMascot || uploadingMascot}
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {savingMascot ? "Đang lưu..." : "Lưu linh vật AI"}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
