import type { Project, Task } from "@/types/database";

function escapeIcs(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function toIcsDate(dateStr: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!match) return null;
  return `${match[1]}${match[2]}${match[3]}`;
}

export function downloadProjectIcs(project: Project, tasks: Task[]): void {
  const nowStamp =
    new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Kabanio//Student Project Manager//VI",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${escapeIcs(`Kabanio - ${project.name}`)}`,
  ];

  if (project.deadline) {
    const dt = toIcsDate(project.deadline);
    if (dt) {
      lines.push(
        "BEGIN:VEVENT",
        `UID:project-${project.id}@kabanio`,
        `DTSTAMP:${nowStamp}`,
        `DTSTART;VALUE=DATE:${dt}`,
        `SUMMARY:${escapeIcs(`[DEADLINE DỰ ÁN] ${project.name}`)}`,
        `DESCRIPTION:${escapeIcs(project.description || "Hạn chót dự án trên Kabanio")}`,
        "END:VEVENT"
      );
    }
  }

  for (const task of tasks) {
    if (!task.due_date || task.status === "done") continue;
    const dt = toIcsDate(task.due_date);
    if (!dt) continue;
    lines.push(
      "BEGIN:VEVENT",
      `UID:task-${task.id}@kabanio`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART;VALUE=DATE:${dt}`,
      `SUMMARY:${escapeIcs(`[${project.name}] ${task.title}`)}`,
      `DESCRIPTION:${escapeIcs(task.description || `Ưu tiên: ${task.priority}`)}`,
      "END:VEVENT"
    );
  }

  lines.push("END:VCALENDAR");

  const blob = new Blob([lines.join("\r\n")], {
    type: "text/calendar;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/gi, "-")}-deadlines.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
