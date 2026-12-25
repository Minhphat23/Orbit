export async function registerOrbitServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return null;
  }
  try {
    const existing = await navigator.serviceWorker.getRegistration("/sw.js");
    if (existing) {
      return existing;
    }
    return await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch {
    return null;
  }
}

export function getNotificationPermission(): NotificationPermission | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

export async function requestOrbitNotificationPermission(): Promise<
  NotificationPermission | "unsupported"
> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }

  let permission = Notification.permission;
  if (permission === "default") {
    try {
      permission = await Notification.requestPermission();
    } catch {
      permission = Notification.permission;
    }
  }

  if (permission === "granted") {
    await registerOrbitServiceWorker();
  }

  return permission;
}

export async function showOrbitIncomingNotification(
  title: string,
  body: string,
  url = "/chat",
  force = false
): Promise<void> {
  if (
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    !("Notification" in window)
  ) {
    return;
  }

  if (!force && document.visibilityState === "visible") {
    return;
  }

  if (Notification.permission !== "granted") {
    return;
  }

  const safeTitle = title.trim() || "Orbit";
  const safeUrl = url.trim() || "/chat";

  const swReg = await registerOrbitServiceWorker();
  if (swReg && typeof swReg.showNotification === "function") {
    try {
      await swReg.showNotification(safeTitle, {
        body,
        icon: "/icon.svg",
        badge: "/icon.svg",
        data: { url: safeUrl },
      });
      return;
    } catch {
      // Fallback to window Notification API below
    }
  }

  try {
    const notification = new Notification(safeTitle, {
      body,
      icon: "/icon.svg",
    });
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
  } catch {
    // Ignore environments where window Notification constructor is disallowed
  }
}
