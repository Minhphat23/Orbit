"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import type { User } from "@supabase/supabase-js";
import { CountdownBadge } from "@/components/CountdownBadge";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import {
  createProject,
  joinProjectByCode,
  listUserProjects,
} from "@/lib/projects";
import { PROJECT_TEMPLATES } from "@/lib/templates";
import type { ProjectWithProgress } from "@/types/database";

function formatDeadline(deadline: string | null): string {
  if (!deadline) return "Không có hạn";
  const parsed = new Date(deadline);
  if (Number.isNaN(parsed.getTime())) return deadline;
  return parsed.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export default function ProjectsPage() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);

  const [projects, setProjects] = useState<ProjectWithProgress[]>([]);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);

  // Create project form state
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [deadline, setDeadline] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState(
    PROJECT_TEMPLATES[0].id
  );
  const [creating, setCreating] = useState(false);
  const [createMessage, setCreateMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Join project form state (auto-prefills ?join=CODE when scanning QR invite)
  const [inviteCode, setInviteCode] = useState(() => {
    if (typeof window === "undefined") return "";
    const code = new URLSearchParams(window.location.search).get("join");
    return code ? code.trim().toUpperCase() : "";
  });
  const [joining, setJoining] = useState(false);
  const [joinMessage, setJoinMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Copy feedback state
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadProjects = useCallback(async (userId: string) => {
    setPageError(null);
    try {
      const data = await listUserProjects(userId);
      setProjects(data);
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : "Không thể tải danh sách dự án."
      );
    } finally {
      setLoadedUserId(userId);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      return;
    }

    let active = true;

    supabase.auth
      .getUser()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setUser(null);
        } else {
          setUser(data.user ?? null);
        }
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!user) {
      return;
    }

    let active = true;
    listUserProjects(user.id)
      .then((data) => {
        if (!active) return;
        setProjects(data);
        setPageError(null);
        setLoadedUserId(user.id);
      })
      .catch((err) => {
        if (!active) return;
        setPageError(
          err instanceof Error ? err.message : "Không thể tải danh sách dự án."
        );
        setLoadedUserId(user.id);
      });

    return () => {
      active = false;
    };
  }, [user]);

  const projectsLoading = Boolean(user) && loadedUserId !== user?.id;
  const visibleProjects = user ? projects : [];

  async function handleCreateProject(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!user) return;

    setCreating(true);
    setCreateMessage(null);
    try {
      const created = await createProject({
        name,
        description,
        deadline: deadline || null,
        userId: user.id,
        userEmail: user.email ?? "",
      });

      const selectedTemplate =
        PROJECT_TEMPLATES.find((t) => t.id === selectedTemplateId) ??
        PROJECT_TEMPLATES[0];
      let taskWarning = "";

      if (selectedTemplate.tasks.length > 0) {
        const starterTasks = selectedTemplate.tasks.map((task) => ({
          project_id: created.id,
          title: task.title,
          description: task.description,
          priority: task.priority,
          status: "todo" as const,
          due_date: created.deadline,
        }));
        const { error: tasksError } = await supabase
          .from("tasks")
          .insert(starterTasks);
        if (tasksError) {
          taskWarning = ` (chưa thể tạo công việc mẫu: ${tasksError.message})`;
        }
      }

      setName("");
      setDescription("");
      setDeadline("");
      setSelectedTemplateId(PROJECT_TEMPLATES[0].id);
      setCreateMessage({
        type: "success",
        text: `Đã tạo dự án "${created.name}" (mã mời: ${created.invite_code})${
          selectedTemplate.tasks.length > 0 && !taskWarning
            ? ` với ${selectedTemplate.tasks.length} công việc mẫu`
            : ""
        }.${taskWarning}`,
      });
      await loadProjects(user.id);
    } catch (err) {
      setCreateMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Tạo dự án thất bại.",
      });
    } finally {
      setCreating(false);
    }
  }

  async function handleJoinProject(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!user) return;

    setJoining(true);
    setJoinMessage(null);
    try {
      const joined = await joinProjectByCode(
        inviteCode,
        user.id,
        user.email ?? ""
      );
      setInviteCode("");
      setJoinMessage({
        type: "success",
        text: `Đã tham gia dự án "${joined.name}".`,
      });
      await loadProjects(user.id);
    } catch (err) {
      setJoinMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Không thể tham gia dự án.",
      });
    } finally {
      setJoining(false);
    }
  }

  async function handleCopyCode(projectId: string, code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(projectId);
      setTimeout(() => {
        setCopiedId((current) => (current === projectId ? null : current));
      }, 2000);
    } catch {
      // Fallback ignored if clipboard permission is unavailable
    }
  }

  if (authLoading) {
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-12 text-slate-900">
        <div className="mx-auto max-w-6xl">
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
            Đang tải thông tin phiên đăng nhập...
          </div>
        </div>
      </main>
    );
  }

  if (!isSupabaseConfigured) {
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-12 text-slate-900">
        <div className="mx-auto max-w-xl rounded-2xl border border-amber-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-semibold text-slate-900">
            Chưa cấu hình Supabase
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Vui lòng cấu hình biến môi trường{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
              NEXT_PUBLIC_SUPABASE_URL
            </code>{" "}
            và{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
              NEXT_PUBLIC_SUPABASE_ANON_KEY
            </code>{" "}
            để sử dụng tính năng dự án.
          </p>
        </div>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-16 text-slate-900">
        <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-2xl font-bold text-slate-900">
            Quản lý dự án nhóm
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Bạn cần đăng nhập để tạo dự án mới hoặc tham gia dự án bằng mã mời.
          </p>
          <Link
            href="/login"
            className="mt-6 inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-700"
          >
            Đi tới trang đăng nhập
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-8">
        <header className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Dự án &amp; Đồ án
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Tạo dự án mới, chia sẻ mã mời cho thành viên hoặc theo dõi tiến độ
              nhóm.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/projects/my-tasks"
              className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              ✅ Việc của tôi
            </Link>
            {user.email ? (
              <span className="inline-flex w-fit items-center rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600">
                {user.email}
              </span>
            ) : null}
          </div>
        </header>

        <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Form: Tạo dự án / đồ án mới */}
          <form
            onSubmit={handleCreateProject}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2"
          >
            <h2 className="text-lg font-semibold text-slate-900">
              Tạo dự án / đồ án mới
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Hệ thống sẽ tự động tạo mã mời 6 ký tự và gán bạn làm nhóm
              trưởng.
            </p>

            <div className="mt-4">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">
                Mẫu dự án khởi tạo
              </span>
              <div className="flex flex-wrap gap-2">
                {PROJECT_TEMPLATES.map((tpl) => {
                  const selected = tpl.id === selectedTemplateId;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setSelectedTemplateId(tpl.id)}
                      title={tpl.description}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                        selected
                          ? "border-indigo-600 bg-indigo-50 text-indigo-700 shadow-xs"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100"
                      }`}
                    >
                      <span>{tpl.icon}</span>
                      <span>{tpl.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-1">
                <label
                  htmlFor="project-name"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  Tên dự án <span className="text-rose-500">*</span>
                </label>
                <input
                  id="project-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="VD: Đồ án Web Quản lý Sinh viên"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                />
              </div>

              <div className="sm:col-span-1">
                <label
                  htmlFor="project-deadline"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  Deadline
                </label>
                <input
                  id="project-deadline"
                  type="date"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="project-description"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  Mô tả ngắn
                </label>
                <textarea
                  id="project-description"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Mục tiêu, môn học hoặc phạm vi công việc của nhóm..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                />
              </div>
            </div>

            {createMessage ? (
              <p
                className={`mt-3 rounded-lg px-3 py-2 text-xs font-medium ${
                  createMessage.type === "success"
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-rose-50 text-rose-700"
                }`}
              >
                {createMessage.text}
              </p>
            ) : null}

            <div className="mt-4 flex justify-end">
              <button
                type="submit"
                disabled={creating || !name.trim()}
                className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {creating ? "Đang tạo..." : "Tạo dự án"}
              </button>
            </div>
          </form>

          {/* Form: Tham gia bằng mã mời */}
          <form
            onSubmit={handleJoinProject}
            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Tham gia bằng mã mời
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Nhập mã gồm 6 ký tự từ nhóm trưởng để tham gia vào dự án.
              </p>

              <div className="mt-4">
                <label
                  htmlFor="invite-code"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  Mã mời (6 ký tự)
                </label>
                <input
                  id="invite-code"
                  type="text"
                  maxLength={6}
                  required
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder="VD: AB3K9P"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-center font-mono text-base font-semibold tracking-widest text-slate-900 uppercase outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                />
              </div>

              {joinMessage ? (
                <p
                  className={`mt-3 rounded-lg px-3 py-2 text-xs font-medium ${
                    joinMessage.type === "success"
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-rose-50 text-rose-700"
                  }`}
                >
                  {joinMessage.text}
                </p>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={joining || inviteCode.trim().length < 6}
              className="mt-4 inline-flex w-full items-center justify-center rounded-xl border border-indigo-600 bg-indigo-50 px-4 py-2 text-sm font-medium text-indigo-700 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {joining ? "Đang tham gia..." : "Tham gia dự án"}
            </button>
          </form>
        </section>

        {/* Danh sách dự án */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900">
              Danh sách dự án của bạn ({visibleProjects.length})
            </h2>
          </div>

          {pageError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
              {pageError}
            </div>
          ) : null}

          {projectsLoading ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
                />
              ))}
            </div>
          ) : visibleProjects.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <p className="text-sm font-medium text-slate-700">
                Bạn chưa tham gia dự án nào.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Hãy tạo dự án mới ở trên hoặc nhập mã mời từ thành viên khác.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {visibleProjects.map((project) => (
                <article
                  key={project.id}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-300 hover:shadow-md"
                >
                  <Link
                    href={`/projects/${project.id}`}
                    className="block flex-1 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="line-clamp-1 text-base font-semibold text-slate-900 transition group-hover:text-indigo-600">
                        {project.name}
                      </h3>
                      <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                        {formatDeadline(project.deadline)}
                      </span>
                    </div>

                    <p className="line-clamp-2 min-h-10 text-sm text-slate-600">
                      {project.description || "Chưa có mô tả cho dự án này."}
                    </p>

                    {project.deadline && (
                      <div>
                        <CountdownBadge
                          deadline={project.deadline}
                          done={
                            project.total_tasks > 0 &&
                            project.done_tasks === project.total_tasks
                          }
                          compact
                        />
                      </div>
                    )}

                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span>
                          Tiến độ: {project.done_tasks}/{project.total_tasks}{" "}
                          công việc
                        </span>
                        <span className="font-semibold text-slate-900">
                          {project.progress}%
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-indigo-600 transition-all"
                          style={{ width: `${project.progress}%` }}
                        />
                      </div>
                    </div>
                  </Link>

                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-500">Mã mời:</span>
                      <code className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold tracking-wider text-slate-800">
                        {project.invite_code}
                      </code>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyCode(project.id, project.invite_code)
                      }
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                    >
                      {copiedId === project.id ? "Đã sao chép" : "Sao chép"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
