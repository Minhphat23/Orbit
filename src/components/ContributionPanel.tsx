"use client";

import React, { useMemo } from "react";
import { ProgressBar } from "@/components/ProgressBar";
import { getDisplayName } from "@/lib/profile";
import type {
  MemberRole,
  Project,
  ProjectMember,
  Task,
  UserProfile,
} from "@/types/database";

export interface ContributionPanelProps {
  project: Project;
  members: ProjectMember[];
  tasks: Task[];
  profilesMap: Record<string, UserProfile>;
}

interface MemberMetric {
  member: ProjectMember;
  displayName: string;
  avatarUrl: string;
  total: number;
  done: number;
  doing: number;
  todo: number;
  overdue: number;
  completionPct: number;
  sharePct: number;
}

const ROLE_LABELS: Record<MemberRole, string> = {
  leader: "Trưởng nhóm",
  co_leader: "Phó nhóm",
  member: "Thành viên",
};

const ROLE_BADGE_CLASS: Record<MemberRole, string> = {
  leader: "bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-600/20",
  co_leader: "bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/20",
  member: "bg-slate-50 text-slate-700 ring-1 ring-inset ring-slate-500/20",
};

function getLocalTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatDateVi(value: string | null): string {
  if (!value) return "Chưa đặt";
  const key = value.slice(0, 10);
  const [y, m, d] = key.split("-").map(Number);
  if (!y || !m || !d) return value;
  return new Date(y, m - 1, d).toLocaleDateString("vi-VN");
}

function isOverdue(task: Task, todayKey: string): boolean {
  if (!task.due_date || task.status === "done") return false;
  return task.due_date.slice(0, 10) < todayKey;
}

export const ContributionPanel: React.FC<ContributionPanelProps> = ({
  project,
  members,
  tasks,
  profilesMap,
}) => {
  const todayKey = getLocalTodayKey();

  const summary = useMemo(() => {
    const totalTasks = tasks.length;
    const totalDone = tasks.filter((t) => t.status === "done").length;
    const overallPct =
      totalTasks > 0 ? Math.round((totalDone / totalTasks) * 100) : 0;

    const memberIds = new Set(members.map((m) => m.user_id));
    const unassignedCount = tasks.filter(
      (t) => !t.assignee_id || !memberIds.has(t.assignee_id)
    ).length;

    const metrics: MemberMetric[] = members.map((member) => {
      const profile = profilesMap[member.user_id];
      const displayName = getDisplayName(profile, member.user_email);
      const assigned = tasks.filter((t) => t.assignee_id === member.user_id);

      const total = assigned.length;
      const done = assigned.filter((t) => t.status === "done").length;
      const doing = assigned.filter((t) => t.status === "doing").length;
      const todo = assigned.filter((t) => t.status === "todo").length;
      const overdue = assigned.filter((t) => isOverdue(t, todayKey)).length;

      const completionPct = total > 0 ? Math.round((done / total) * 100) : 0;
      const sharePct =
        totalDone > 0 ? Math.round((done / totalDone) * 100) : 0;

      return {
        member,
        displayName,
        avatarUrl: profile?.avatar_url?.trim() || "",
        total,
        done,
        doing,
        todo,
        overdue,
        completionPct,
        sharePct,
      };
    });

    metrics.sort(
      (a, b) => b.done - a.done || b.completionPct - a.completionPct || b.total - a.total
    );

    return {
      totalTasks,
      totalDone,
      overallPct,
      unassignedCount,
      metrics,
    };
  }, [members, profilesMap, tasks, todayKey]);

  const handleExportMarkdown = () => {
    const memberEmailMap = new Map(members.map((m) => [m.user_id, m.user_email]));
    const getAssigneeName = (assigneeId: string | null) => {
      if (!assigneeId) return "Chưa phân công";
      return getDisplayName(
        profilesMap[assigneeId],
        memberEmailMap.get(assigneeId)
      );
    };

    const completedTasks = tasks.filter((t) => t.status === "done");
    const pendingTasks = tasks.filter((t) => t.status !== "done");

    const lines: string[] = [
      `# Báo cáo tiến độ dự án: ${project.name}`,
      "",
      `- **Ngày xuất:** ${formatDateVi(todayKey)}`,
      `- **Hạn dự án:** ${formatDateVi(project.deadline)}`,
      `- **Tiến độ tổng thể:** ${summary.overallPct}% (${summary.totalDone}/${summary.totalTasks} công việc hoàn thành)`,
      `- **Số thành viên:** ${members.length}`,
      ...(project.description ? [`- **Mô tả:** ${project.description}`] : []),
      "",
      "## Bảng đóng góp thành viên (Chống gánh team)",
      "",
      "| Thành viên | Vai trò | Tổng việc | Đã xong | Đang làm | Cần làm | Quá hạn | Hoàn thành | Tỷ trọng đóng góp |",
      "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
      ...summary.metrics.map(
        (m) =>
          `| ${m.displayName} | ${ROLE_LABELS[m.member.role]} | ${m.total} | ${m.done} | ${m.doing} | ${m.todo} | ${m.overdue} | ${m.completionPct}% | ${m.sharePct}% |`
      ),
      "",
      `*(Chưa phân công: ${summary.unassignedCount} công việc)*`,
      "",
      `## Công việc đã hoàn thành (${completedTasks.length})`,
      "",
      ...(completedTasks.length > 0
        ? completedTasks.map(
            (t) =>
              `- [x] **${t.title}** — Phụ trách: ${getAssigneeName(t.assignee_id)} | Hạn: ${formatDateVi(t.due_date)}`
          )
        : ["- Chưa có công việc nào hoàn thành."]),
      "",
      `## Công việc chưa hoàn thành (${pendingTasks.length})`,
      "",
      ...(pendingTasks.length > 0
        ? pendingTasks.map((t) => {
            const statusText = t.status === "doing" ? "Đang làm" : "Cần làm";
            const overdueText = isOverdue(t, todayKey) ? " ⚠️ Quá hạn" : "";
            return `- [ ] **${t.title}** (${statusText}${overdueText}) — Phụ trách: ${getAssigneeName(t.assignee_id)} | Hạn: ${formatDateVi(t.due_date)}`;
          })
        : ["- Tất cả công việc đã hoàn thành!"]),
      "",
    ];

    const blob = new Blob([lines.join("\n")], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const safeSlug =
      project.name
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "du-an";

    const link = document.createElement("a");
    link.href = url;
    link.download = `bao-cao-${safeSlug}-${todayKey}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="space-y-4">
      <div className="glass-surface rounded-2xl p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Đóng góp thành viên &amp; Chống gánh team
            </h2>
            <p className="text-sm text-slate-600">
              Tổng tiến độ: <span className="font-semibold">{summary.overallPct}%</span>{" "}
              ({summary.totalDone}/{summary.totalTasks} việc)
              {summary.unassignedCount > 0 && (
                <span className="ml-2 text-amber-700 font-medium">
                  • {summary.unassignedCount} việc chưa phân công
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/80 px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-white cursor-pointer"
            >
              📄 Xuất báo cáo (.md)
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 cursor-pointer"
            >
              🖨️ In / Lưu PDF
            </button>
          </div>
        </div>

        <div className="mt-4">
          <ProgressBar
            percent={summary.overallPct}
            label="Tiến độ chung của nhóm"
          />
        </div>
      </div>

      <div className="glass-surface overflow-hidden rounded-2xl">
        {summary.metrics.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Chưa có thành viên nào trong dự án.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-slate-200/70 bg-slate-50/60 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Thành viên</th>
                  <th className="px-3 py-3">Vai trò</th>
                  <th className="px-3 py-3 text-center">Được giao</th>
                  <th className="px-3 py-3 text-center">Đã xong</th>
                  <th className="px-3 py-3 text-center">Đang làm</th>
                  <th className="px-3 py-3 text-center">Cần làm</th>
                  <th className="px-3 py-3 text-center">Quá hạn</th>
                  <th className="px-3 py-3 text-center">Đóng góp chung</th>
                  <th className="px-4 py-3 w-48">Tỉ lệ hoàn thành</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60">
                {summary.metrics.map((row) => {
                  const initial = row.displayName.charAt(0).toUpperCase() || "?";
                  return (
                    <tr key={row.member.user_id} className="hover:bg-white/40">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {row.avatarUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={row.avatarUrl}
                              alt={row.displayName}
                              className="h-9 w-9 rounded-full object-cover ring-1 ring-slate-200"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">
                              {initial}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900">
                              {row.displayName}
                            </p>
                            <p className="truncate text-xs text-slate-500">
                              {row.member.user_email}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${ROLE_BADGE_CLASS[row.member.role]}`}
                        >
                          {ROLE_LABELS[row.member.role]}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-center font-semibold text-slate-800">
                        {row.total}
                      </td>
                      <td className="px-3 py-3 text-center font-semibold text-emerald-700">
                        {row.done}
                      </td>
                      <td className="px-3 py-3 text-center font-semibold text-blue-700">
                        {row.doing}
                      </td>
                      <td className="px-3 py-3 text-center font-semibold text-amber-700">
                        {row.todo}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span
                          className={
                            row.overdue > 0
                              ? "inline-flex min-w-6 justify-center rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700"
                              : "text-slate-400"
                          }
                        >
                          {row.overdue}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-center font-semibold text-indigo-700">
                        {row.sharePct}%
                      </td>
                      <td className="px-4 py-3">
                        <ProgressBar percent={row.completionPct} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};

export default ContributionPanel;
