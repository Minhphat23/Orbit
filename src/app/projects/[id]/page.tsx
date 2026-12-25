"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ActivityLogDrawer } from "@/components/ActivityLogDrawer";
import { AiBreakdownModal } from "@/components/AiBreakdownModal";
import { AiSummaryPanel } from "@/components/AiSummaryPanel";
import { AiToolsPanel } from "@/components/AiToolsPanel";
import { AvailabilityGrid } from "@/components/AvailabilityGrid";
import { ContributionPanel } from "@/components/ContributionPanel";
import { CountdownBadge } from "@/components/CountdownBadge";
import { DeadlineCalendar } from "@/components/DeadlineCalendar";
import { ExpenseSplitter } from "@/components/ExpenseSplitter";
import { InviteQrModal } from "@/components/InviteQrModal";
import { KudosFeedbackPanel } from "@/components/KudosFeedbackPanel";
import { MeetingNotesModal } from "@/components/MeetingNotesModal";
import { PeerReviewPanel } from "@/components/PeerReviewPanel";
import { ProgressBar } from "@/components/ProgressBar";
import { ProjectNotesResources } from "@/components/ProjectNotesResources";
import { RoleVotingModal } from "@/components/RoleVotingModal";
import { SpinWheelModal } from "@/components/SpinWheelModal";
import { TaskAiReview } from "@/components/TaskAiReview";
import { TaskAttachments } from "@/components/TaskAttachments";
import { TaskBoard } from "@/components/TaskBoard";
import { TaskComments } from "@/components/TaskComments";
import { TaskModal } from "@/components/TaskModal";
import { TaskSubtasks } from "@/components/TaskSubtasks";
import { useTheme } from "@/components/ThemeProvider";
import { useProjectRealtime } from "@/hooks/useProjectRealtime";
import { logProjectActivity } from "@/lib/activity";
import { fireConfetti } from "@/lib/confetti";
import { downloadProjectIcs } from "@/lib/ics";
import { getDisplayName, getProfilesMap } from "@/lib/profile";
import { deleteProject, leaveProject } from "@/lib/projects";
import { playAlert, playClick, playSuccess } from "@/lib/sounds";
import { supabase } from "@/lib/supabase";
import { awardUserXp } from "@/lib/v3";
import {
  listTasksReactions,
  REACTION_EMOJIS,
  toggleTaskReaction,
  type ReactionEmoji,
  type TaskReactionRow,
  type TaskReactionSummary,
} from "@/lib/v5";
import {
  Project,
  ProjectMember,
  Task,
  TaskPriority,
  TaskStatus,
  UserProfile,
} from "@/types/database";

function formatDate(dateStr: string | null): string {
  if (!dateStr) return "Không có hạn";
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr.slice(0, 10);
  return parsed.toLocaleDateString("vi-VN");
}

function ProjectDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const projectId = Array.isArray(params?.id) ? params.id[0] : (params?.id ?? "");
  const { userId, userEmail, profile, refreshProfile } = useTheme();
  const actorName = getDisplayName(profile, userEmail);

  const [project, setProject] = useState<Project | null>(null);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [profilesMap, setProfilesMap] = useState<Record<string, UserProfile>>({});
  const [tasks, setTasks] = useState<Task[]>([]);
  const [reactions, setReactions] = useState<TaskReactionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [activeGroup, setActiveGroup] = useState<
    "work" | "ai" | "team" | "docs"
  >("work");
  const [workView, setWorkView] = useState<"kanban" | "calendar">("kanban");
  const [teamView, setTeamView] = useState<
    "contribution" | "logistics" | "kudos" | "peer"
  >("contribution");
  const [demoMode, setDemoMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterAssignee, setFilterAssignee] = useState("all");
  const [filterPriority, setFilterPriority] = useState<"all" | TaskPriority>("all");

  const [modalOpen, setModalOpen] = useState(false);
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [meetingOpen, setMeetingOpen] = useState(false);
  const [votingOpen, setVotingOpen] = useState(false);
  const [spinOpen, setSpinOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);

  const fetchProjectData = useCallback(async () => {
    if (!projectId) return;

    const [projectRes, membersRes, tasksRes] = await Promise.all([
      supabase.from("projects").select("*").eq("id", projectId).single(),
      supabase
        .from("project_members")
        .select("*")
        .eq("project_id", projectId)
        .order("joined_at", { ascending: true }),
      supabase
        .from("tasks")
        .select("*")
        .eq("project_id", projectId)
        .order("created_at", { ascending: true }),
    ]);

    if (projectRes.error || !projectRes.data) {
      setError(projectRes.error?.message || "Không tìm thấy dự án.");
      setLoading(false);
      return;
    }

    const loadedMembers = (membersRes.data as ProjectMember[] | null) ?? [];
    const loadedTasks = (tasksRes.data as Task[] | null) ?? [];
    setError(null);
    setNowMs(Date.now());
    setProject(projectRes.data as Project);
    setMembers(loadedMembers);
    setTasks(loadedTasks);
    if (loadedMembers.length > 0) {
      getProfilesMap(loadedMembers.map((m) => m.user_id))
        .then(setProfilesMap)
        .catch(() => {});
    }
    if (loadedTasks.length > 0) {
      listTasksReactions(loadedTasks.map((t) => t.id))
        .then(setReactions)
        .catch(() => {});
    } else {
      setReactions([]);
    }
    setLoading(false);
  }, [projectId]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) return fetchProjectData();
    });
    return () => {
      active = false;
    };
  }, [fetchProjectData]);

  useProjectRealtime(projectId, fetchProjectData);

  const handleCopyInviteCode = async () => {
    if (!project?.invite_code) return;
    try {
      await navigator.clipboard.writeText(project.invite_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleStatusChange = async (taskId: string, nextStatus: TaskStatus) => {
    const targetTask = tasks.find((t) => t.id === taskId);
    const { error: updateError } = await supabase
      .from("tasks")
      .update({ status: nextStatus })
      .eq("id", taskId);

    if (updateError) {
      setError(updateError.message || "Không thể cập nhật trạng thái.");
      return;
    }

    setTasks((prev) =>
      prev.map((task) =>
        task.id === taskId ? { ...task, status: nextStatus } : task
      )
    );

    if (nextStatus === "done" && targetTask?.status !== "done") {
      playSuccess();
      fireConfetti();
      void awardUserXp(userId, 15).then(() => refreshProfile());
    } else {
      playClick();
    }

    const statusLabel =
      nextStatus === "done"
        ? "Đã xong"
        : nextStatus === "doing"
          ? "Đang làm"
          : "Cần làm";
    void logProjectActivity(
      projectId,
      userId,
      actorName,
      `đã chuyển "${targetTask?.title ?? "công việc"}" sang ${statusLabel}`
    );
  };

  const handleToggleSos = async (taskId: string, nextSos: boolean) => {
    const targetTask = tasks.find((t) => t.id === taskId);
    const { error: updateError } = await supabase
      .from("tasks")
      .update({ is_sos: nextSos })
      .eq("id", taskId);

    if (updateError) {
      setError(updateError.message || "Không thể cập nhật cờ SOS.");
      return;
    }

    setTasks((prev) =>
      prev.map((task) =>
        task.id === taskId ? { ...task, is_sos: nextSos } : task
      )
    );

    if (nextSos) {
      playAlert();
    } else {
      playClick();
    }

    void logProjectActivity(
      projectId,
      userId,
      actorName,
      nextSos
        ? `🆘 đã bật cờ cầu cứu cho "${targetTask?.title ?? "công việc"}"`
        : `đã tắt cờ SOS của "${targetTask?.title ?? "công việc"}"`
    );
  };

  const handleToggleReaction = async (
    taskId: string,
    emoji: ReactionEmoji
  ) => {
    if (!userId) return;
    const currentlyMine = reactions.some(
      (r) => r.task_id === taskId && r.user_id === userId && r.emoji === emoji
    );

    setReactions((prev) =>
      currentlyMine
        ? prev.filter(
            (r) =>
              !(
                r.task_id === taskId &&
                r.user_id === userId &&
                r.emoji === emoji
              )
          )
        : [...prev, { task_id: taskId, user_id: userId, emoji }]
    );

    try {
      await toggleTaskReaction(taskId, userId, emoji, currentlyMine);
    } catch {
      listTasksReactions(tasks.map((t) => t.id))
        .then(setReactions)
        .catch(() => {});
    }
  };

  const openCreateModal = () => {
    setSelectedTask(null);
    setModalOpen(true);
  };

  const openEditModal = (task: Task) => {
    setSelectedTask(task);
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setSelectedTask(null);
  };

  const handleLeaveOrDelete = async () => {
    if (!project || !userId) return;
    if (isLeader) {
      if (
        !window.confirm(
          `Bạn là Trưởng nhóm. Bạn có chắc muốn XÓA vĩnh viễn dự án "${project.name}" cùng toàn bộ công việc không?`
        )
      ) {
        return;
      }
      setLeaving(true);
      try {
        await deleteProject(project.id);
        router.push("/projects");
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Không thể xóa dự án."
        );
        setLeaving(false);
      }
      return;
    }

    if (!window.confirm(`Bạn có chắc muốn rời khỏi nhóm "${project.name}"?`)) {
      return;
    }
    setLeaving(true);
    try {
      await logProjectActivity(
        project.id,
        userId,
        actorName,
        "đã rời khỏi nhóm"
      );
      await leaveProject(project.id, userId);
      router.push("/projects");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể rời khỏi nhóm.");
      setLeaving(false);
    }
  };

  const handleSaved = () => {
    const wasEditing = Boolean(selectedTask);
    const taskTitle = selectedTask?.title;
    closeModal();
    fetchProjectData();
    void logProjectActivity(
      projectId,
      userId,
      actorName,
      wasEditing
        ? `đã cập nhật công việc "${taskTitle ?? ""}"`
        : "đã thêm một công việc mới"
    );
  };

  const myMembership = members.find((m) => m.user_id === userId);
  const isLeader = myMembership?.role === "leader";
  const canManage =
    myMembership?.role === "leader" || myMembership?.role === "co_leader";

  const totalTasks = tasks.length;
  const doneTasks = tasks.filter((t) => t.status === "done").length;
  const progressPercent = totalTasks > 0 ? (doneTasks / totalTasks) * 100 : 0;

  const memberWorkload: Record<string, number> = {};
  for (const t of tasks) {
    if (t.assignee_id && t.status !== "done") {
      memberWorkload[t.assignee_id] = (memberWorkload[t.assignee_id] ?? 0) + 1;
    }
  }

  const reactionsMap: Record<string, TaskReactionSummary[]> = {};
  for (const t of tasks) {
    if (t.status !== "done") continue;
    reactionsMap[t.id] = REACTION_EMOJIS.map((emoji) => {
      const matching = reactions.filter(
        (r) => r.task_id === t.id && r.emoji === emoji
      );
      return {
        emoji,
        count: matching.length,
        mine: Boolean(userId && matching.some((r) => r.user_id === userId)),
      };
    });
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredTasks = tasks.filter((t) => {
    if (
      normalizedQuery &&
      !t.title.toLowerCase().includes(normalizedQuery) &&
      !t.description.toLowerCase().includes(normalizedQuery)
    ) {
      return false;
    }
    if (filterAssignee === "unassigned" && t.assignee_id !== null) return false;
    if (
      filterAssignee !== "all" &&
      filterAssignee !== "unassigned" &&
      t.assignee_id !== filterAssignee
    ) {
      return false;
    }
    if (filterPriority !== "all" && t.priority !== filterPriority) return false;
    return true;
  });

  if (loading && !project) {
    return (
      <main className="mx-auto w-full max-w-6xl px-4 py-8">
        <p className="text-sm text-gray-500">Đang tải thông tin dự án...</p>
      </main>
    );
  }

  if (error && !project) {
    return (
      <main className="mx-auto w-full max-w-6xl px-4 py-8">
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
          <p className="mb-3 font-medium">{error}</p>
          <Link
            href="/projects"
            className="inline-flex items-center text-sm font-medium text-indigo-600 hover:text-indigo-700"
          >
            ← Quay lại danh sách dự án
          </Link>
        </div>
      </main>
    );
  }

  if (!project) return null;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/projects"
          className="inline-flex items-center text-sm font-medium text-gray-600 hover:text-indigo-600"
        >
          ← Quay lại danh sách dự án
        </Link>
        <button
          type="button"
          onClick={() => setDemoMode((prev) => !prev)}
          className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
            demoMode
              ? "bg-indigo-600 text-white shadow-sm"
              : "glass-surface text-gray-700 hover:bg-white/80"
          }`}
        >
          {demoMode ? "✕ Thoát Trình chiếu" : "📽️ Trình chiếu tiến độ"}
        </button>
      </div>

      {project.pinned_announcement?.trim() && (
        <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-amber-300/80 bg-amber-50/90 px-4 py-3 text-sm text-amber-900 shadow-sm">
          <span className="text-base">📌</span>
          <div>
            <span className="font-semibold">Thông báo ghim: </span>
            <span>{project.pinned_announcement}</span>
          </div>
        </div>
      )}

      <section className="mb-6 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-gray-900">{project.name}</h1>
            {project.description && (
              <p className="max-w-2xl text-sm text-gray-600">
                {project.description}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2.5 pt-1 text-xs text-gray-600">
              <span className="rounded-md bg-gray-100 px-2.5 py-1 font-medium">
                Hạn dự án: {formatDate(project.deadline)}
              </span>
              {project.deadline && (
                <CountdownBadge
                  deadline={project.deadline}
                  done={totalTasks > 0 && doneTasks === totalTasks}
                />
              )}
              <span className="inline-flex items-center gap-2 rounded-md bg-indigo-50 px-2.5 py-1 font-medium text-indigo-700">
                Mã mời: <code className="font-mono">{project.invite_code}</code>
                <button
                  type="button"
                  onClick={handleCopyInviteCode}
                  className="rounded bg-white px-2 py-0.5 text-xs font-semibold text-indigo-600 ring-1 ring-indigo-200 hover:bg-indigo-100"
                >
                  {copied ? "Đã chép" : "Sao chép"}
                </button>
              </span>
            </div>
          </div>

          {!demoMode && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setQrOpen(true)}
                className="rounded-lg border border-gray-200 bg-white/80 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-white"
              >
                📱 Mã QR
              </button>
              <button
                type="button"
                onClick={() => downloadProjectIcs(project, tasks)}
                className="rounded-lg border border-gray-200 bg-white/80 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-white"
                title="Tải file lịch .ics để nhập vào Google / Apple Calendar"
              >
                📅 Lịch .ics
              </button>
              <button
                type="button"
                onClick={() => setSpinOpen(true)}
                className="rounded-lg border border-gray-200 bg-white/80 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-white"
              >
                🎡 Vòng quay
              </button>
              <ActivityLogDrawer projectId={project.id} />
              <button
                type="button"
                onClick={() => setVotingOpen(true)}
                className="rounded-lg border border-gray-200 bg-white/80 px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-white"
              >
                🗳️ Bầu phó nhóm
              </button>
              <button
                type="button"
                onClick={() => setMeetingOpen(true)}
                className="rounded-lg border border-purple-200 bg-purple-50 px-3.5 py-2 text-sm font-semibold text-purple-700 hover:bg-purple-100"
              >
                📝 Biên bản họp AI
              </button>
              {isLeader && (
                <button
                  type="button"
                  onClick={() => setBreakdownOpen(true)}
                  className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  ✨ AI chia việc
                </button>
              )}
              {canManage && (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
                >
                  + Thêm công việc
                </button>
              )}
              {myMembership && (
                <button
                  type="button"
                  disabled={leaving}
                  onClick={() => void handleLeaveOrDelete()}
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                >
                  {leaving
                    ? "Đang xử lý..."
                    : isLeader
                      ? "🗑️ Xóa dự án"
                      : "🚪 Rời nhóm"}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 border-t border-gray-100 pt-5 md:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
              Thành viên ({members.length})
            </p>
            {members.length === 0 ? (
              <p className="text-xs text-gray-400">Chưa có thành viên</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {members.map((member) => {
                  const prof = profilesMap[member.user_id];
                  const displayName = getDisplayName(prof, member.user_email);
                  const todayStr = new Date().toISOString().slice(0, 10);
                  const todayMood =
                    prof?.daily_mood_date === todayStr ? prof.daily_mood : "";
                  const isFocusing = Boolean(
                    prof?.focus_until &&
                      Date.parse(prof.focus_until) > nowMs
                  );
                  return (
                    <span
                      key={member.user_id}
                      className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 py-1 pl-1.5 pr-3 text-xs font-medium text-slate-700"
                    >
                      {prof?.avatar_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={prof.avatar_url}
                          alt={displayName}
                          className="h-5 w-5 rounded-full object-cover"
                        />
                      ) : (
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-semibold text-white">
                          {displayName.charAt(0).toUpperCase()}
                        </span>
                      )}
                      <span>{displayName}</span>
                      {todayMood && (
                        <span
                          title={`Tâm trạng hôm nay: ${todayMood}`}
                          className="text-[11px]"
                        >
                          {todayMood.split(" ")[0]}
                        </span>
                      )}
                      {isFocusing && (
                        <span
                          title="Đang bật đồng hồ tập trung Pomodoro"
                          className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700"
                        >
                          🎧 Tập trung
                        </span>
                      )}
                      {member.role === "leader" && (
                        <span className="rounded-full bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                          Nhóm trưởng
                        </span>
                      )}
                      {member.role === "co_leader" && (
                        <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                          Phó nhóm
                        </span>
                      )}
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-col justify-center">
            <ProgressBar
              percent={progressPercent}
              label={`Tiến độ (${doneTasks}/${totalTasks} công việc)`}
            />
          </div>
        </div>
      </section>

      {error && (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
          {error}
        </div>
      )}

      {!demoMode && (
        <div className="mb-6">
          <AiSummaryPanel
            projectName={project.name}
            deadline={project.deadline}
            tasks={tasks}
          />
        </div>
      )}

      {demoMode ? (
        <div className="space-y-6">
          <ContributionPanel
            project={project}
            members={members}
            tasks={tasks}
            profilesMap={profilesMap}
          />
          <TaskBoard
            tasks={tasks}
            members={members}
            profilesMap={profilesMap}
            currentUserId={userId}
            canManage={canManage}
            onStatusChange={handleStatusChange}
            onSelectTask={openEditModal}
          />
        </div>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap gap-2">
            {(
              [
                { id: "work", label: "📋 Công việc" },
                { id: "ai", label: "🤖 AI Studio" },
                { id: "team", label: "👥 Nhóm" },
                { id: "docs", label: "📚 Tài liệu" },
              ] as const
            ).map((group) => (
              <button
                key={group.id}
                type="button"
                onClick={() => {
                  playClick();
                  setActiveGroup(group.id);
                }}
                className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
                  activeGroup === group.id
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "glass-surface text-gray-700 hover:bg-white/80"
                }`}
              >
                {group.label}
              </button>
            ))}
          </div>

          {activeGroup === "work" && (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: "kanban", label: "Bảng Kanban" },
                    { id: "calendar", label: "📅 Lịch Deadline" },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => {
                      playClick();
                      setWorkView(sub.id);
                    }}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      workView === sub.id
                        ? "bg-slate-900 text-white"
                        : "bg-white/75 text-slate-700 hover:bg-white"
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>

              <div className="glass-surface mb-4 flex flex-wrap items-center gap-2 rounded-2xl p-3">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="🔍 Tìm công việc..."
                  className="min-w-[180px] flex-1 rounded-xl border border-gray-200 bg-white/90 px-3 py-1.5 text-sm outline-none focus:border-indigo-500"
                />
                <select
                  aria-label="Lọc theo người phụ trách"
                  value={filterAssignee}
                  onChange={(e) => setFilterAssignee(e.target.value)}
                  className="rounded-xl border border-gray-200 bg-white/90 px-3 py-1.5 text-xs font-medium text-gray-700"
                >
                  <option value="all">Tất cả thành viên</option>
                  <option value="unassigned">Chưa phân công</option>
                  {members.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {getDisplayName(profilesMap[m.user_id], m.user_email)}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Lọc theo độ ưu tiên"
                  value={filterPriority}
                  onChange={(e) =>
                    setFilterPriority(e.target.value as "all" | TaskPriority)
                  }
                  className="rounded-xl border border-gray-200 bg-white/90 px-3 py-1.5 text-xs font-medium text-gray-700"
                >
                  <option value="all">Mọi độ ưu tiên</option>
                  <option value="high">Ưu tiên Cao</option>
                  <option value="medium">Ưu tiên Trung bình</option>
                  <option value="low">Ưu tiên Thấp</option>
                </select>
                {(searchQuery || filterAssignee !== "all" || filterPriority !== "all") && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setFilterAssignee("all");
                      setFilterPriority("all");
                    }}
                    className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50"
                  >
                    Xóa lọc
                  </button>
                )}
              </div>

              {workView === "kanban" ? (
                <TaskBoard
                  tasks={filteredTasks}
                  members={members}
                  profilesMap={profilesMap}
                  currentUserId={userId}
                  canManage={canManage}
                  reactionsMap={reactionsMap}
                  onToggleReaction={handleToggleReaction}
                  onStatusChange={handleStatusChange}
                  onToggleSos={handleToggleSos}
                  onSelectTask={openEditModal}
                />
              ) : (
                <DeadlineCalendar
                  tasks={filteredTasks}
                  members={members}
                  profilesMap={profilesMap}
                  onSelectTask={openEditModal}
                />
              )}
            </>
          )}

          {activeGroup === "ai" && (
            <AiToolsPanel
              project={project}
              tasks={tasks}
              memberNames={members.map((m) =>
                getDisplayName(profilesMap[m.user_id], m.user_email)
              )}
            />
          )}

          {activeGroup === "team" && (
            <>
              <div className="mb-4 flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: "contribution", label: "📊 Đóng góp & Báo cáo" },
                    { id: "logistics", label: "🗓️ Lịch rảnh & Quỹ" },
                    { id: "kudos", label: "💛 Kudos & Góp ý" },
                    { id: "peer", label: "⭐ Đánh giá cuối kỳ" },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => {
                      playClick();
                      setTeamView(sub.id);
                    }}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      teamView === sub.id
                        ? "bg-slate-900 text-white"
                        : "bg-white/75 text-slate-700 hover:bg-white"
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>

              {teamView === "contribution" && (
                <ContributionPanel
                  project={project}
                  members={members}
                  tasks={tasks}
                  profilesMap={profilesMap}
                />
              )}

              {teamView === "logistics" && (
                <div className="space-y-6">
                  <AvailabilityGrid
                    projectId={project.id}
                    userId={userId}
                    members={members}
                    profilesMap={profilesMap}
                  />
                  <ExpenseSplitter
                    projectId={project.id}
                    userId={userId}
                    members={members}
                    profilesMap={profilesMap}
                  />
                </div>
              )}

              {teamView === "kudos" && (
                <KudosFeedbackPanel
                  projectId={project.id}
                  userId={userId}
                  members={members}
                  profilesMap={profilesMap}
                />
              )}

              {teamView === "peer" && (
                <PeerReviewPanel
                  projectId={project.id}
                  members={members}
                  currentUserId={userId}
                  profilesMap={profilesMap}
                />
              )}
            </>
          )}

          {activeGroup === "docs" && (
            <ProjectNotesResources
              project={project}
              userId={userId}
              canManage={canManage}
              onProjectUpdated={fetchProjectData}
            />
          )}
        </>
      )}

      {modalOpen && (
        <TaskModal
          projectId={project.id}
          members={members}
          profilesMap={profilesMap}
          memberWorkload={memberWorkload}
          allTasks={tasks}
          currentUserId={userId}
          canManage={canManage}
          task={selectedTask}
          onClose={closeModal}
          onSaved={handleSaved}
          subtasksSlot={
            selectedTask ? <TaskSubtasks taskId={selectedTask.id} /> : undefined
          }
          reviewSlot={
            selectedTask ? (
              <TaskAiReview
                taskTitle={selectedTask.title}
                taskDescription={selectedTask.description}
              />
            ) : undefined
          }
          attachmentsSlot={
            selectedTask ? (
              <TaskAttachments
                projectId={project.id}
                taskId={selectedTask.id}
                currentUserId={userId}
                canManage={canManage}
                profilesMap={profilesMap}
              />
            ) : undefined
          }
          commentsSlot={
            selectedTask ? (
              <TaskComments
                taskId={selectedTask.id}
                members={members}
                profilesMap={profilesMap}
              />
            ) : undefined
          }
        />
      )}

      {meetingOpen && (
        <MeetingNotesModal
          projectId={project.id}
          projectName={project.name}
          deadline={project.deadline}
          canManage={canManage}
          onClose={() => setMeetingOpen(false)}
          onTasksCreated={() => {
            fetchProjectData();
            void logProjectActivity(
              projectId,
              userId,
              actorName,
              "đã tách công việc mới từ Biên bản họp AI"
            );
          }}
        />
      )}

      {breakdownOpen && isLeader && (
        <AiBreakdownModal
          projectId={project.id}
          projectName={project.name}
          description={project.description}
          deadline={project.deadline}
          onClose={() => setBreakdownOpen(false)}
          onCreated={() => {
            fetchProjectData();
            void logProjectActivity(
              projectId,
              userId,
              actorName,
              "đã dùng AI chia nhỏ và thêm công việc mới"
            );
          }}
        />
      )}

      {votingOpen && (
        <RoleVotingModal
          projectId={project.id}
          members={members}
          currentUserId={userId}
          isLeader={isLeader}
          profilesMap={profilesMap}
          onClose={() => setVotingOpen(false)}
          onUpdated={() => {
            fetchProjectData();
            void logProjectActivity(
              projectId,
              userId,
              actorName,
              "đã cập nhật vai trò Phó nhóm"
            );
          }}
        />
      )}

      {qrOpen && (
        <InviteQrModal
          projectName={project.name}
          inviteCode={project.invite_code}
          onClose={() => setQrOpen(false)}
        />
      )}

      {spinOpen && (
        <SpinWheelModal
          members={members}
          profilesMap={profilesMap}
          onClose={() => setSpinOpen(false)}
        />
      )}
    </main>
  );
}

export default function ProjectDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-gray-500">
          Đang tải dự án...
        </div>
      }
    >
      <ProjectDetailContent />
    </Suspense>
  );
}
