"use client";

import React, { useEffect, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { clearMyNote, listActiveNotes, saveMyNote } from "@/lib/chat";
import type { UserNote } from "@/types/orbit";

interface OrbitNotesBarProps {
  userId: string;
  userAvatar?: string | null;
  userName: string;
}

const MAX_NOTE_LENGTH = 60;

export function OrbitNotesBar({
  userId,
  userAvatar,
  userName,
}: OrbitNotesBarProps) {
  const [notes, setNotes] = useState<UserNote[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadNotes() {
      try {
        const active = await listActiveNotes();
        if (!cancelled) {
          setNotes(active);
        }
      } catch {
        // Ignore silent fetch failures on optional notes table
      }
    }

    void loadNotes();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const myNote = notes.find((n) => n.user_id === userId) ?? null;
  const otherNotes = notes.filter((n) => n.user_id !== userId);

  const openModal = () => {
    setDraft(myNote?.content ?? "");
    setError(null);
    setModalOpen(true);
  };

  const reloadNotes = async () => {
    const active = await listActiveNotes();
    setNotes(active);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await saveMyNote(userId, draft.slice(0, MAX_NOTE_LENGTH));
      await reloadNotes();
      setModalOpen(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể lưu ghi chú 24h."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true);
    setError(null);
    try {
      await clearMyNote(userId);
      await reloadNotes();
      setDraft("");
      setModalOpen(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể xóa ghi chú 24h."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="border-b border-line bg-surface px-3 py-2.5">
        <div className="flex items-end gap-3 overflow-x-auto pt-1 pb-0.5">
          {/* Current user's note slot */}
          <button
            type="button"
            onClick={openModal}
            className="group flex w-16 shrink-0 flex-col items-center text-center focus:outline-none"
          >
            <div
              className={`mb-1 max-w-full rounded-2xl border px-2 py-1 text-[11px] leading-tight transition ${
                myNote?.content
                  ? "border-cobalt/30 bg-cobalt-tint text-ink"
                  : "border-line bg-bubble-in text-cobalt group-hover:border-cobalt/40"
              }`}
            >
              <span className="line-clamp-2 break-words">
                {myNote?.content ? myNote.content.slice(0, MAX_NOTE_LENGTH) : "+ Ghi chú"}
              </span>
            </div>
            <Avatar src={userAvatar} name={userName} size="md" />
            <span className="mt-1 w-full truncate text-[11px] font-medium text-muted">
              Ghi chú
            </span>
          </button>

          {/* Other users' active 24h notes */}
          {otherNotes.map((note) => (
            <div
              key={note.user_id}
              title={note.content}
              className="flex w-16 shrink-0 flex-col items-center text-center"
            >
              <div className="mb-1 max-w-full rounded-2xl border border-line bg-page px-2 py-1">
                <p className="line-clamp-2 break-words text-[11px] leading-tight text-ink">
                  {note.content}
                </p>
              </div>
              <Avatar
                src={note.avatar_url}
                name={note.username || "Bạn bè"}
                size="md"
              />
              <span className="mt-1 w-full truncate text-[11px] text-muted">
                {note.username || "Bạn bè"}
              </span>
            </div>
          ))}
        </div>
      </div>

      {modalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm overflow-hidden rounded-3xl border border-line bg-surface p-5 text-ink">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-ink">Ghi chú 24h</h2>
                <p className="text-xs text-muted">
                  Chia sẻ trạng thái ngắn trong 24 giờ
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Đóng"
                className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition hover:bg-bubble-in hover:text-ink"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-3">
              <div>
                <textarea
                  rows={2}
                  maxLength={MAX_NOTE_LENGTH}
                  value={draft}
                  onChange={(e) =>
                    setDraft(e.target.value.slice(0, MAX_NOTE_LENGTH))
                  }
                  placeholder="Bạn đang nghĩ gì hôm nay?"
                  className="w-full resize-none rounded-2xl border border-line bg-page px-3.5 py-2.5 text-sm text-ink placeholder:text-muted focus:border-cobalt focus:outline-none"
                />
                <div className="mt-1 flex justify-end text-[11px] text-muted">
                  {draft.length}/{MAX_NOTE_LENGTH}
                </div>
              </div>

              {error ? (
                <p
                  className="rounded-xl px-3 py-2 text-xs font-medium"
                  style={{
                    color: "var(--danger)",
                    backgroundColor: "var(--danger-bg)",
                  }}
                >
                  {error}
                </p>
              ) : null}

              <div className="flex items-center justify-end gap-2 pt-1">
                {myNote ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleClear}
                    className="rounded-xl border border-line bg-bubble-in px-3.5 py-2 text-xs font-semibold transition hover:bg-page disabled:opacity-60"
                    style={{ color: "var(--danger)" }}
                  >
                    Xóa ghi chú
                  </button>
                ) : null}
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-cobalt px-4 py-2 text-xs font-semibold text-white transition hover:bg-cobalt-hover disabled:opacity-60"
                >
                  {saving ? "Đang lưu..." : "Lưu ghi chú"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
