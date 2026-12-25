import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "app.kabanio.superapp",
  appName: "Kabanio",
  webDir: "capacitor-web",
  server: {
    url: "https://kabanio-nif2.vercel.app",
    cleartext: false,
    allowNavigation: [
      "kabanio-nif2.vercel.app",
      "*.supabase.co",
      "accounts.google.com",
    ],
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
