const LOCKED_CONVS_KEY = "orbit_locked_convs";
const UNLOCKED_SESSION_KEY = "orbit_unlocked_convs_session";

function readSet(storage: Storage, key: string): Set<string> {
  try {
    const raw = storage.getItem(key);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export function getLockedConversationIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  return readSet(localStorage, LOCKED_CONVS_KEY);
}

export function isConversationLocked(conversationId: string): boolean {
  return getLockedConversationIds().has(conversationId);
}

export function setConversationLocked(
  conversationId: string,
  locked: boolean
): void {
  if (typeof window === "undefined") return;
  const set = getLockedConversationIds();
  if (locked) set.add(conversationId);
  else set.delete(conversationId);
  try {
    localStorage.setItem(LOCKED_CONVS_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // ignore
  }
}

export function isConversationUnlockedThisSession(
  conversationId: string
): boolean {
  if (typeof window === "undefined") return false;
  return readSet(sessionStorage, UNLOCKED_SESSION_KEY).has(conversationId);
}

export function markConversationUnlockedThisSession(
  conversationId: string
): void {
  if (typeof window === "undefined") return;
  const set = readSet(sessionStorage, UNLOCKED_SESSION_KEY);
  set.add(conversationId);
  try {
    sessionStorage.setItem(
      UNLOCKED_SESSION_KEY,
      JSON.stringify(Array.from(set))
    );
  } catch {
    // ignore
  }
}
