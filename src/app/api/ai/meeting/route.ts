import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { requireApiUser } from "@/lib/aiAuth";
import type { TaskPriority } from "@/types/database";

interface MeetingRequestBody {
  projectName?: string;
  notes: string;
  deadline?: string | null;
}

interface SuggestedMeetingTask {
  title: string;
  description: string;
  priority: TaskPriority;
  due_date: string | null;
}

interface MeetingResponseBody {
  summary: string;
  tasks: SuggestedMeetingTask[];
}

const VALID_PRIORITIES = new Set<TaskPriority>(["low", "medium", "high"]);
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function sanitizePriority(value: unknown): TaskPriority {
  if (typeof value === "string" && VALID_PRIORITIES.has(value as TaskPriority)) {
    return value as TaskPriority;
  }
  return "medium";
}

function sanitizeDueDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!DATE_REGEX.test(trimmed)) return null;
  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? null : trimmed;
}

function sanitizeMeetingResponse(raw: unknown): MeetingResponseBody {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error("AI response is not a JSON object");
  }

  const record = raw as Record<string, unknown>;
  const summary =
    typeof record.summary === "string" ? record.summary.trim() : "";

  if (!Array.isArray(record.tasks)) {
    throw new Error("AI response tasks field is not an array");
  }

  const tasks: SuggestedMeetingTask[] = [];
  for (const item of record.tasks) {
    if (typeof item !== "object" || item === null) continue;
    const taskRecord = item as Record<string, unknown>;
    const title =
      typeof taskRecord.title === "string" ? taskRecord.title.trim() : "";
    if (!title) continue;

    const description =
      typeof taskRecord.description === "string"
        ? taskRecord.description.trim()
        : "";

    tasks.push({
      title,
      description,
      priority: sanitizePriority(taskRecord.priority),
      due_date: sanitizeDueDate(taskRecord.due_date),
    });
  }

  return { summary, tasks };
}

export async function POST(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof NextResponse) return auth;

  let body: Partial<MeetingRequestBody>;
  try {
    const parsed: unknown = await req.json();
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: "Dữ liệu yêu cầu không hợp lệ." },
        { status: 400 }
      );
    }
    body = parsed as Partial<MeetingRequestBody>;
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu JSON không hợp lệ." },
      { status: 400 }
    );
  }

  const notes = typeof body.notes === "string" ? body.notes.trim() : "";
  if (!notes) {
    return NextResponse.json(
      { error: "Nội dung ghi chú cuộc họp (notes) không được để trống." },
      { status: 400 }
    );
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: "Máy chủ chưa cấu hình GEMINI_API_KEY." },
      { status: 500 }
    );
  }

  const projectName =
    typeof body.projectName === "string" && body.projectName.trim()
      ? body.projectName.trim()
      : "Dự án nhóm";
  const deadline =
    typeof body.deadline === "string" && body.deadline.trim()
      ? body.deadline.trim()
      : null;
  const today = new Date().toISOString().slice(0, 10);

  const prompt = [
    "Bạn là thư ký cuộc họp thông minh cho nhóm sinh viên đại học.",
    `Hôm nay là ngày ${today}.`,
    `Dự án: "${projectName}".`,
    deadline
      ? `Hạn chót dự án: ${deadline}. Các ngày due_date nếu có phải theo định dạng YYYY-MM-DD và hợp lý với hạn chót này.`
      : "Nếu có mốc thời gian trong ghi chú, hãy quy đổi sang định dạng YYYY-MM-DD (hoặc để null nếu không rõ).",
    "Hãy đọc ghi chú cuộc họp lộn xộn sau, tóm tắt ngắn gọn các quyết định chính bằng tiếng Việt và tách thành danh sách công việc cụ thể (action items):",
    `"""\n${notes}\n"""`,
    'Trả về một đối tượng JSON có đúng cấu trúc: {"summary": string, "tasks": [{"title": string, "description": string, "priority": "low" | "medium" | "high", "due_date": string | null}]}.',
  ].join("\n");

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      },
    });

    const text = response.text?.trim() ?? "";
    const parsedJson: unknown = JSON.parse(text);
    const result = sanitizeMeetingResponse(parsedJson);

    return NextResponse.json(result);
  } catch (error) {
    console.error(
      "AI meeting error:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      { error: "Không thể tóm tắt ghi chú cuộc họp bằng AI. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
