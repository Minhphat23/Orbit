const PIN_STORAGE_KEY = "orbit_pin_hash";
const PIN_SESSION_KEY = "orbit_pin_unlocked";
const PIN_PATTERN = /^\d{4}$/;

function fallbackHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const salted = `orbit-pin:${input}`;
  for (let i = 0; i < salted.length; i += 1) {
    const code = salted.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + (i << 3);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const part2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `fb:${part1}${part2}`;
}

async function hashPin(pin: string): Promise<string> {
  if (
    typeof globalThis !== "undefined" &&
    globalThis.crypto &&
    globalThis.crypto.subtle &&
    typeof TextEncoder !== "undefined"
  ) {
    try {
      const encoded = new TextEncoder().encode(`orbit-pin:${pin}`);
      const digest = await globalThis.crypto.subtle.digest("SHA-256", encoded);
      const bytes = Array.from(new Uint8Array(digest));
      const hex = bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
      return `sha256:${hex}`;
    } catch {
      return fallbackHash(pin);
    }
  }
  return fallbackHash(pin);
}

export function hasPinEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const stored = window.localStorage.getItem(PIN_STORAGE_KEY);
    return Boolean(stored && stored.trim().length > 0);
  } catch {
    return false;
  }
}

export async function setAppPin(pin: string): Promise<void> {
  if (!PIN_PATTERN.test(pin)) {
    throw new Error("PIN must be exactly 4 digits.");
  }
  if (typeof window === "undefined") return;

  const hashed = await hashPin(pin);
  window.localStorage.setItem(PIN_STORAGE_KEY, hashed);
  markSessionUnlocked();
}

export function clearAppPin(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PIN_STORAGE_KEY);
    window.sessionStorage.removeItem(PIN_SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function verifyAppPin(pin: string): Promise<boolean> {
  if (!PIN_PATTERN.test(pin) || typeof window === "undefined") {
    return false;
  }
  try {
    const stored = window.localStorage.getItem(PIN_STORAGE_KEY);
    if (!stored) return false;
    const hashed = await hashPin(pin);
    return hashed === stored;
  } catch {
    return false;
  }
}

export function isSessionUnlocked(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(PIN_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function markSessionUnlocked(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(PIN_SESSION_KEY, "1");
  } catch {
    // ignore storage errors
  }
}
