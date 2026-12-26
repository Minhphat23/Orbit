export interface ChatFolder {
  id: string;
  name: string;
  conversationIds: string[];
}

const FOLDERS_KEY = "orbit_chat_folders";

export function readChatFolders(): ChatFolder[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(FOLDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ChatFolder[]) : [];
  } catch {
    return [];
  }
}

function writeChatFolders(folders: ChatFolder[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
  } catch {
    // ignore
  }
}

export function createChatFolder(name: string): ChatFolder[] {
  const clean = name.trim().slice(0, 24);
  if (!clean) return readChatFolders();
  const list = readChatFolders();
  const created: ChatFolder = {
    id: `fld_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: clean,
    conversationIds: [],
  };
  const next = [...list, created];
  writeChatFolders(next);
  return next;
}

export function deleteChatFolder(folderId: string): ChatFolder[] {
  const next = readChatFolders().filter((f) => f.id !== folderId);
  writeChatFolders(next);
  return next;
}

export function toggleConversationInFolder(
  folderId: string,
  conversationId: string
): ChatFolder[] {
  const next = readChatFolders().map((f) => {
    if (f.id !== folderId) return f;
    const exists = f.conversationIds.includes(conversationId);
    return {
      ...f,
      conversationIds: exists
        ? f.conversationIds.filter((id) => id !== conversationId)
        : [...f.conversationIds, conversationId],
    };
  });
  writeChatFolders(next);
  return next;
}
