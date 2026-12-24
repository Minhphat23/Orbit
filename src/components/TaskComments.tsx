"use client";

import React, { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { TaskComment } from "@/types/database";

export interface TaskCommentsProps {
  taskId: string;
}

export const TaskComments: React.FC<TaskCommentsProps> = ({ taskId }) => {
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [content, setContent] = useState("");
  const [loadedTaskId, setLoadedTaskId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loading = loadedTaskId !== taskId;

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
                  {comment.user_email || "Thành viên"}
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
                {comment.content}
              </p>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <input
          type="text"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Nhập bình luận..."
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
  );
};

export default TaskComments;
