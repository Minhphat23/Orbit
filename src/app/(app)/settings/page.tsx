"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Avatar } from "@/components/Avatar";
import { useOrbit } from "@/components/ThemeProvider";
import { callOrbitAi } from "@/lib/aiClient";
import { isDeveloperAccount } from "@/lib/developer";
import {
  canDrawNativeBubbles,
  getNativeFcmToken,
  isAndroidNativeApp,
  openNativeOverlaySettings,
  saveDevicePushToken,
  showNativeTestBubble,
} from "@/lib/fcm";
import { uploadOrbitImage } from "@/lib/media";
import {
  getNotificationPermission,
  requestOrbitNotificationPermission,
} from "@/lib/notifications";
import { clearAppPin, hasPinEnabled, setAppPin } from "@/lib/pinLock";
import { getDisplayName, saveMyProfile } from "@/lib/profile";
import { getRecentAccounts, saveRecentAccount } from "@/lib/recentAccounts";
import { isSoundMuted, playClickSound, setSoundMuted } from "@/lib/sounds";
import { supabase } from "@/lib/supabase";

export default function SettingsPage() {
  const router = useRouter();
  const {
    userId,
    userEmail,
    profile,
    setProfile,
    theme,
    resolvedTheme,
    setTheme,
    fontSize,
    setFontSize,
  } = useOrbit();

  const isDev = isDeveloperAccount(userEmail);

  const [usernameDraft, setUsernameDraft] = useState<string | null>(null);
  const [avatarDraft, setAvatarDraft] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [soundMuted, setSoundMutedState] = useState(() => isSoundMuted());
  const [notifPerm, setNotifPerm] = useState(() => getNotificationPermission());
  const [pinOn, setPinOn] = useState(() => hasPinEnabled());
  const [pinInput, setPinInput] = useState("");
  const [showPinForm, setShowPinForm] = useState(false);

  const [testingPush, setTestingPush] = useState(false);
  const [overlayAllowed, setOverlayAllowed] = useState(() =>
    canDrawNativeBubbles()
  );
  const [nativeApk] = useState(() => isAndroidNativeApp());
  const [fcmToken, setFcmToken] = useState(() => getNativeFcmToken());
  const [savingOnline, setSavingOnline] = useState(false);
  const [storageBytes, setStorageBytes] = useState(() => {
    if (typeof window === "undefined") return 0;
    try {
      let total = 0;
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i) || "";
        total += k.length + (localStorage.getItem(k)?.length || 0);
      }
      return total * 2;
    } catch {
      return 0;
    }
  });
  const showOnline = profile?.show_online !== false;

  const handleToggleOnline = async () => {
    if (!userId || savingOnline) return;
    setSavingOnline(true);
    const next = !showOnline;
    try {
      const saved = await saveMyProfile(userId, { show_online: next });
      setProfile(saved);
      setBanner({
        type: "success",
        text: next
          ? "Trạng thái: Đang hoạt động."
          : "Trạng thái: Đã ẩn hoạt động.",
      });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Không thể đổi trạng thái.",
      });
    } finally {
      setSavingOnline(false);
    }
  };

  const handleCleanStorage = async () => {
    try {
      const keysToClear = [
        "orbit_local_read_at",
        "orbit_manual_unread_convs",
      ];
      keysToClear.forEach((k) => localStorage.removeItem(k));
      if ("caches" in window) {
        const names = await caches.keys();
        await Promise.all(names.map((n) => caches.delete(n)));
      }
      let total = 0;
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i) || "";
        total += k.length + (localStorage.getItem(k)?.length || 0);
      }
      setStorageBytes(total * 2);
      setBanner({
        type: "success",
        text: "Đã dọn sạch bộ nhớ đệm giúp Orbit chạy mượt hơn.",
      });
    } catch {
      setBanner({ type: "error", text: "Không thể dọn bộ nhớ đệm." });
    }
  };

  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const username =
    usernameDraft ?? profile?.username ?? (userEmail?.split("@")[0] || "");
  const avatarUrl = avatarDraft ?? profile?.avatar_url ?? "";
  const displayName = getDisplayName({ username, email: userEmail });

  const handleOpenOverlayPerm = () => {
    openNativeOverlaySettings();
    setTimeout(() => setOverlayAllowed(canDrawNativeBubbles()), 1500);
  };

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

  const handleEnableNotif = async () => {
    const perm = await requestOrbitNotificationPermission();
    setNotifPerm(perm);
    if (perm === "granted") {
      setBanner({
        type: "success",
        text: "Đã bật thông báo đẩy khi có tin nhắn mới.",
      });
    } else if (perm === "denied") {
      setBanner({
        type: "error",
        text: "Trình duyệt/điện thoại đang chặn thông báo. Hãy bật lại trong Cài đặt thiết bị.",
      });
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pinInput)) {
      setBanner({ type: "error", text: "Mã PIN phải gồm đúng 4 chữ số." });
      return;
    }
    await setAppPin(pinInput);
    setPinOn(true);
    setPinInput("");
    setShowPinForm(false);
    setBanner({
      type: "success",
      text: "Đã bật khóa ứng dụng bằng mã PIN 4 số.",
    });
  };

  const handleDisablePin = () => {
    clearAppPin();
    setPinOn(false);
    setShowPinForm(false);
    setBanner({ type: "success", text: "Đã tắt khóa mã PIN." });
  };

  // Developer-only actions
  const handleDevTestPush = async () => {
    if (!userId) return;
    setTestingPush(true);
    setBanner(null);
    try {
      const tok = getNativeFcmToken();
      if (tok) {
        await saveDevicePushToken(userId, tok, "android");
        setFcmToken(tok);
      }
      setOverlayAllowed(canDrawNativeBubbles());
      const res = await callOrbitAi<{ sent: number; total: number }>(
        "/api/push/test",
        { senderName: displayName, avatarUrl: avatarUrl || "" }
      );
      setBanner({
        type: "success",
        text: `Đã bắn Push FCM thử tới ${res.sent}/${res.total} thiết bị!`,
      });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Test thông báo thất bại.",
      });
    } finally {
      setTestingPush(false);
    }
  };

  const handleDevPopBubbleNow = () => {
    if (!canDrawNativeBubbles()) {
      openNativeOverlaySettings();
      setBanner({
        type: "error",
        text: "Hãy bật quyền “Hiển thị trên ứng dụng khác” cho Orbit trước rồi bấm lại.",
      });
      return;
    }
    const ok = showNativeTestBubble(
      "test",
      displayName,
      "Bong bóng nổi kiểu Messenger đang hoạt động!",
      avatarUrl || ""
    );
    if (ok) {
      setBanner({
        type: "success",
        text: "Đã bật bong bóng nổi! Thử thoát ra màn hình chính / mở app khác để kéo thả & bấm bung cửa sổ chat.",
      });
    } else {
      setBanner({
        type: "error",
        text: "Tính năng này chỉ chạy trực tiếp bên trong Orbit.apk mới nhất trên Android.",
      });
    }
  };

  const handleDevClearCache = () => {
    try {
      localStorage.removeItem("orbit_pinned_convs");
      localStorage.removeItem("orbit_archived_convs");
      localStorage.removeItem("orbit_hidden_convs");
      localStorage.removeItem("orbit_manual_unread_convs");
      localStorage.removeItem("orbit_local_read_at");
      setBanner({
        type: "success",
        text: "Đã xóa sạch cache cục bộ (ghim, chưa đọc, lưu trữ local).",
      });
    } catch {
      setBanner({ type: "error", text: "Không thể xóa cache." });
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.replace("/login");
  };

  if (!userId) return null;

  return (
    <main className="h-full w-full overflow-y-auto bg-page px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-2xl space-y-6 pb-8">
        <header className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              Cài đặt
            </h1>
            <p className="text-xs text-muted">
              Quản lý hồ sơ, giao diện Porcelain &amp; Cobalt và quyền riêng tư.
            </p>
          </div>
          {isDev && (
            <span className="rounded-full bg-cobalt-tint px-3 py-1 text-[11px] font-bold text-cobalt">
              Nhà phát hành
            </span>
          )}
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

        {/* Appearance Card (System Auto / Light / Dark) */}
        <section className="rounded-3xl border border-line bg-surface p-5 sm:p-6">
          <h2 className="text-sm font-semibold text-ink">
            Giao diện (Porcelain &amp; Cobalt)
          </h2>
          <p className="mt-1 text-xs text-muted">
            Mặc định tự động đồng bộ Sáng / Tối theo điện thoại (hiện tại:{" "}
            <strong className="text-ink">
              {resolvedTheme === "dark" ? "Tối" : "Sáng"}
            </strong>
            ).
          </p>

          <div className="mt-4 grid grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => setTheme("system")}
              className={`flex flex-col items-start gap-2 rounded-2xl border p-3 text-left transition ${
                theme === "system"
                  ? "border-cobalt bg-cobalt-tint"
                  : "border-line bg-page hover:border-cobalt/40"
              }`}
            >
              <div className="flex items-center gap-1">
                <span className="h-3.5 w-3.5 rounded-full border border-[#E2E8F0] bg-[#FFFFFF]" />
                <span className="h-3.5 w-3.5 rounded-full border border-[#233552] bg-[#0B1320]" />
              </div>
              <div>
                <p className="text-xs font-semibold text-ink">Tự động</p>
                <p className="text-[10px] text-muted">Theo điện thoại</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setTheme("light")}
              className={`flex flex-col items-start gap-2 rounded-2xl border p-3 text-left transition ${
                theme === "light"
                  ? "border-cobalt bg-cobalt-tint"
                  : "border-line bg-page hover:border-cobalt/40"
              }`}
            >
              <div className="flex items-center gap-1">
                <span className="h-3.5 w-3.5 rounded-full border border-[#E2E8F0] bg-[#FFFFFF]" />
                <span className="h-3.5 w-3.5 rounded-full bg-[#0A49B5]" />
              </div>
              <div>
                <p className="text-xs font-semibold text-ink">Sáng</p>
                <p className="text-[10px] text-muted">Porcelain</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setTheme("dark")}
              className={`flex flex-col items-start gap-2 rounded-2xl border p-3 text-left transition ${
                theme === "dark"
                  ? "border-cobalt bg-cobalt-tint"
                  : "border-line bg-page hover:border-cobalt/40"
              }`}
            >
              <div className="flex items-center gap-1">
                <span className="h-3.5 w-3.5 rounded-full border border-[#233552] bg-[#0B1320]" />
                <span className="h-3.5 w-3.5 rounded-full bg-[#2B6CE6]" />
              </div>
              <div>
                <p className="text-xs font-semibold text-ink">Tối</p>
                <p className="text-[10px] text-muted">Deep Cobalt</p>
              </div>
            </button>
          </div>

          <div className="mt-5 border-t border-line pt-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-ink">Cỡ chữ hiển thị</p>
                <p className="text-[11px] text-muted">
                  Tùy chỉnh cỡ chữ dễ đọc trên điện thoại.
                </p>
              </div>
              <div className="flex gap-1.5">
                {(
                  [
                    { id: "sm", label: "Nhỏ" },
                    { id: "md", label: "Vừa" },
                    { id: "lg", label: "Lớn" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFontSize(opt.id)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      fontSize === opt.id
                        ? "bg-cobalt text-white"
                        : "border border-line bg-page text-muted hover:text-ink"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Notifications, Floating Bubbles, Sound & PIN Privacy */}
        <section className="rounded-3xl border border-line bg-surface p-5 sm:p-6 space-y-5">
          {nativeApk && (
            <>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold text-ink">
                    Bong bóng chat nổi
                  </h2>
                  <p className="text-xs text-muted">
                    {overlayAllowed
                      ? "Đang bật — chạm bong bóng để chat ngay trên mọi ứng dụng."
                      : "Bật quyền “Hiển thị trên ứng dụng khác” để dùng bong bóng kiểu Messenger."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleOpenOverlayPerm}
                  className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    overlayAllowed
                      ? "bg-cobalt-tint text-cobalt"
                      : "bg-cobalt text-white hover:bg-cobalt-hover"
                  }`}
                >
                  {overlayAllowed ? "Đã bật ✓" : "Bật ngay"}
                </button>
              </div>
              <div className="h-px bg-line" />
            </>
          )}

          {/* 2-State Online Presence (Đang hoạt động / Ẩn hoạt động) */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Trạng thái hoạt động
              </h2>
              <p className="text-xs text-muted">
                {showOnline
                  ? "Đang hoạt động — bạn bè thấy chấm xanh khi bạn online."
                  : "Đang ẩn — bạn bè không thấy trạng thái hoạt động của bạn."}
              </p>
            </div>
            <button
              type="button"
              disabled={savingOnline}
              onClick={() => void handleToggleOnline()}
              className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                showOnline
                  ? "bg-cobalt text-white"
                  : "border border-line bg-page text-muted"
              }`}
            >
              {showOnline ? "Đang hoạt động" : "Đang ẩn"}
            </button>
          </div>

          <div className="h-px bg-line" />

          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Thông báo tin nhắn
              </h2>
              <p className="text-xs text-muted">
                Nhận thông báo khi có tin nhắn hoặc cuộc gọi mới.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleEnableNotif()}
              disabled={notifPerm === "unsupported"}
              className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                notifPerm === "granted"
                  ? "bg-cobalt-tint text-cobalt"
                  : "bg-cobalt text-white hover:bg-cobalt-hover"
              } disabled:opacity-50`}
            >
              {notifPerm === "granted"
                ? "Đã bật"
                : notifPerm === "unsupported"
                  ? "Không hỗ trợ"
                  : "Bật ngay"}
            </button>
          </div>

          <div className="h-px bg-line" />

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
              className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                !soundMuted
                  ? "bg-cobalt text-white"
                  : "border border-line bg-page text-muted"
              }`}
            >
              {soundMuted ? "Đang tắt" : "Đang bật"}
            </button>
          </div>

          <div className="h-px bg-line" />

          {/* 4-Digit App PIN Lock */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-ink">
                  Khóa ứng dụng bằng mã PIN (4 số)
                </h2>
                <p className="text-xs text-muted">
                  Yêu cầu nhập mã PIN mỗi lần mở lại Orbit trên thiết bị này.
                </p>
              </div>
              {pinOn ? (
                <button
                  type="button"
                  onClick={handleDisablePin}
                  className="shrink-0 rounded-full border border-line bg-page px-4 py-1.5 text-xs font-semibold text-ink hover:border-cobalt/50"
                >
                  Tắt PIN
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowPinForm((prev) => !prev)}
                  className="shrink-0 rounded-full bg-cobalt px-4 py-1.5 text-xs font-semibold text-white hover:bg-cobalt-hover"
                >
                  Đặt PIN
                </button>
              )}
            </div>

            {showPinForm && !pinOn && (
              <form onSubmit={handleSavePin} className="flex items-center gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={pinInput}
                  onChange={(e) =>
                    setPinInput(e.target.value.replace(/\D/g, "").slice(0, 4))
                  }
                  placeholder="Nhập 4 chữ số..."
                  className="w-40 rounded-xl border border-line bg-page px-3.5 py-2 text-center text-sm font-semibold tracking-[0.4em] text-ink outline-none focus:border-cobalt"
                />
                <button
                  type="submit"
                  className="rounded-full bg-cobalt px-4 py-2 text-xs font-semibold text-white hover:bg-cobalt-hover"
                >
                  Lưu PIN
                </button>
              </form>
            )}
          </div>

          <div className="h-px bg-line" />

          {/* Storage & Cache Manager */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Bộ nhớ đệm &amp; Dung lượng
              </h2>
              <p className="text-xs text-muted">
                Đang dùng ~{(storageBytes / 1024).toFixed(1)} KB bộ nhớ đệm cục
                bộ.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCleanStorage()}
              className="shrink-0 rounded-full border border-line bg-page px-4 py-1.5 text-xs font-semibold text-ink transition hover:border-cobalt/50"
            >
              Dọn cache
            </button>
          </div>

          <div className="h-px bg-line" />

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

        {/* Publisher / Developer Diagnostics Panel — ONLY visible to nguyenminhphat166@gmail.com & suylathenao@gmail.com */}
        {isDev && (
          <section className="rounded-3xl border border-cobalt/40 bg-surface p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-cobalt">
                  Công cụ kiểm thử — Nhà phát hành
                </h2>
                <p className="text-xs text-muted">
                  Chỉ hiển thị cho tài khoản quản trị Orbit ({userEmail}).
                </p>
              </div>
              <span className="rounded-full bg-cobalt-tint px-2.5 py-0.5 text-[10px] font-bold text-cobalt">
                v3.3 DEV
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-2xl border border-line bg-page p-3 text-[11px]">
              <div>
                <span className="text-muted">Môi trường:</span>{" "}
                <strong className="text-ink">
                  {nativeApk ? "Android APK" : "Trình duyệt Web"}
                </strong>
              </div>
              <div>
                <span className="text-muted">Quyền Bong bóng:</span>{" "}
                <strong className="text-ink">
                  {overlayAllowed ? "Đã bật ✓" : "Chưa bật"}
                </strong>
              </div>
              <div>
                <span className="text-muted">FCM Token:</span>{" "}
                <strong className="text-ink">
                  {fcmToken ? `${fcmToken.slice(0, 12)}... ✓` : "Chưa có"}
                </strong>
              </div>
              <div>
                <span className="text-muted">Theme:</span>{" "}
                <strong className="text-ink">
                  {theme} ({resolvedTheme})
                </strong>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDevPopBubbleNow}
                className="rounded-full bg-cobalt px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-cobalt-hover"
              >
                Bật Bong bóng thử ngay
              </button>
              <button
                type="button"
                disabled={testingPush}
                onClick={() => void handleDevTestPush()}
                className="rounded-full border border-cobalt/40 bg-cobalt-tint px-3.5 py-2 text-xs font-semibold text-cobalt transition hover:bg-cobalt hover:text-white disabled:opacity-50"
              >
                {testingPush ? "Đang gửi..." : "Test FCM Push từ Server"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const tok = getNativeFcmToken();
                  if (tok) {
                    setFcmToken(tok);
                    void navigator.clipboard?.writeText(tok);
                    setBanner({
                      type: "success",
                      text: "Đã sao chép FCM Token.",
                    });
                  } else {
                    setBanner({
                      type: "error",
                      text: "Không tìm thấy FCM Token trên thiết bị này.",
                    });
                  }
                }}
                className="rounded-full border border-line bg-page px-3.5 py-2 text-xs font-medium text-ink hover:border-cobalt/40"
              >
                Copy FCM Token
              </button>
              <button
                type="button"
                onClick={handleDevClearCache}
                className="rounded-full border border-line bg-page px-3.5 py-2 text-xs font-medium text-muted hover:text-ink"
              >
                Xóa cache local
              </button>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
