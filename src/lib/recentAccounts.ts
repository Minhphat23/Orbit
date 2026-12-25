export interface RecentAccount {
  id: string;
  email: string;
  username: string;
  avatar_url: string | null;
  provider: "google" | "email";
  lastUsedAt: number;
}

const STORAGE_KEY = "orbit_recent_accounts";
const MAX_ACCOUNTS = 4;

export function getRecentAccounts(): RecentAccount[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RecentAccount[];
    return Array.isArray(parsed)
      ? parsed.sort((a, b) => (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0))
      : [];
  } catch {
    return [];
  }
}

export function saveRecentAccount(account: Omit<RecentAccount, "lastUsedAt">): void {
  if (typeof window === "undefined" || !account.email) return;
  try {
    const list = getRecentAccounts().filter(
      (item) => item.id !== account.id && item.email !== account.email
    );
    const next: RecentAccount[] = [
      { ...account, lastUsedAt: Date.now() },
      ...list,
    ].slice(0, MAX_ACCOUNTS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function removeRecentAccount(email: string): RecentAccount[] {
  if (typeof window === "undefined") return [];
  try {
    const next = getRecentAccounts().filter((item) => item.email !== email);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}
