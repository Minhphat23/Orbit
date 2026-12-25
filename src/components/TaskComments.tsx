"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { getDisplayName } from "@/lib/profile";
import { supabase } from "@/lib/supabase";
import { ProjectMember, TaskComment, UserProfile } from "@/types/database";

export interface TaskCommentsProps {
  taskId: string;
  members?: ProjectMember[];
  profilesMap?: Record<string, UserProfile>;
}

function renderCommentContent(text: string): React.ReactNode {
  return text.split(/(@[^\s]+)/g).map((part, idx) =>
    /^@[^\s]+$/.test(part) ? (
      <span
        key={idx}
        className="rounded bg-indigo-100 px-1 py-0.5 font-semibold text-indigo-700"
      >
        {part}
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export const TaskComments: React.FC<TaskCommentsProps> = ({
  taskId,
  members = [],
  profilesMap = {},
}) => {
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [content, setContent] = useState("");
  const [loadedTaskId, setLoadedTaskId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const loading = loadedTaskId !== taskId;

  const mentionMatch = content.match(/@([^\s@]*)$/);
  const mentionQuery = mentionMatch ? mentionMatch[1].toLowerCase() : null;

  const matchingMembers = useMemo(() => {
    if (mentionQuery === null || members.length === 0) return [];
    return members
      .map((member) => ({
        member,
        displayName: getDisplayName(
          profilesMap[member.user_id],
          member.user_email
        ),
      }))
      .filter(
        ({ member, displayName }) =>
          displayName.toLowerCase().includes(mentionQuery) ||
          member.user_email.toLowerCase().includes(mentionQuery)
      )
      .slice(0, 6);
  }, [members, profilesMap, mentionQuery]);

  const handleSelectMention = (displayName: string) => {
    setContent((prev) => prev.replace(/@([^\s@]*)$/, `@${displayName} `));
    inputRef.current?.focus();
  };

  useEffect(() => {
    let cancelled = false;

    const fetchComments = async () => {
      const { data, error: fetchError } = await supabase
        .from("task_comments")
        .select("*")
        .eq("task_id", taskId)
        .order("created_at", { ascending: true });

      if (cancelled) return;

      if (fetchError) {
        setError(fetchError.message || "Không thể tải bình luận.");
      } else {
        setError(null);
        setComments((data as TaskComment[]) ?? []);
      }
      setLoadedTaskId(taskId);
    };

    void fetchComments();

    const channel = supabase
      .channel(`task-comments-${taskId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "task_comments",
          filter: `task_id=eq.${taskId}`,
        },
        (payload) => {
          const incoming = payload.new as TaskComment;
          setComments((prev) =>
            prev.some((item) => item.id === incoming.id)
              ? prev
              : [...prev, incoming]
          );
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [taskId]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed || submitting) return;

    setSubmitting(true);
    setError(null);

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      setSubmitting(false);
      setError("Bạn cần đăng nhập để gửi bình luận.");
      return;
    }

    const { data, error: insertError } = await supabase
      .from("task_comments")
      .insert({
        task_id: taskId,
        user_id: user.id,
        user_email: user.email ?? "",
        content: trimmed,
      })
      .select()
      .single();

    setSubmitting(false);

    if (insertError) {
      setError(insertError.message || "Không thể gửi bình luận.");
      return;
    }

    if (data) {
      const created = data as TaskComment;
      setComments((prev) =>
        prev.some((item) => item.id === created.id) ? prev : [...prev, created]
      );
    }

    setContent("");
  };

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold text-gray-900">
        Bình luận ({comments.length})
      </h3>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-xs text-gray-500">Đang tải bình luận...</p>
      ) : comments.length === 0 ? (
        <p className="text-xs text-gray-500">Chưa có bình luận nào.</p>
      ) : (
        <ul className="max-h-52 space-y-2 overflow-y-auto pr-1">
          {comments.map((comment) => (
            <li
              key={comment.id}
              className="rounded-lg border border-gray-100 bg-gray-50 px-3 py-2"
            >
              <div className="flex items-center justify-between gap-2 text-xs text-gray-500">
                <span className="truncate font-medium text-gray-700">
                  {profilesMap[comment.user_id]?.username?.trim() ||
                    comment.user_email ||
                    "Thành viên"}
                </span>
                <span className="shrink-0">
                  {new Date(comment.created_at).toLocaleString("vi-VN", {
                    day: "2-digit",
                    month: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm text-gray-800">
                {renderCommentContent(comment.content)}
              </p>
            </li>
          ))}
        </ul>
      )}

      <div className="relative">
        {matchingMembers.length > 0 && (
          <ul
            role="listbox"
            aria-label="Gợi ý nhắc tên thành viên"
            className="absolute bottom-full left-0 right-0 z-20 mb-1.5 max-h-44 overflow-y-auto rounded-xl border border-gray-200 bg-white p-1 shadow-lg"
          >
            {matchingMembers.map(({ member, displayName }) => (
              <li key={member.user_id}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSelectMention(displayName)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition hover:bg-indigo-50"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[10px] font-semibold text-indigo-700">
                      {displayName.charAt(0).toUpperCase() || "?"}
                    </span>
                    <span className="truncate font-medium text-gray-900">
                      @{displayName}
                    </span>
                  </span>
                  {member.user_email && (
                    <span className="truncate text-[11px] text-gray-400">
                      {member.user_email}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="text"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Nhập bình luận... (gõ @ để nhắc tên)"
            disabled={submitting}
            className="flex-1 rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:bg-gray-100"
          />
          <button
            type="submit"
            disabled={submitting || !content.trim()}
            className="shrink-0 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {submitting ? "Đang gửi..." : "Gửi"}
          </button>
        </form>
      </div>
    </div>
  );
};

export default TaskComments;
