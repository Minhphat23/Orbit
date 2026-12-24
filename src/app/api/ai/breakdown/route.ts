import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { requireApiUser } from "@/lib/aiAuth";
import type { TaskPriority } from "@/types/database";

interface BreakdownRequestBody {
  projectName: string;
  description?: string;
  deadline?: string | null;
}

interface GeneratedTask {
  title: string;
  description: string;
  priority: TaskPriority;
  due_date: string | null;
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

function sanitizeTasks(raw: unknown): GeneratedTask[] {
  if (!Array.isArray(raw)) {
    throw new Error("AI response is not a JSON array");
  }

  const tasks: GeneratedTask[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    const title = typeof record.title === "string" ? record.title.trim() : "";
    if (!title) continue;

    const description =
      typeof record.description === "string" ? record.description.trim() : "";

    tasks.push({
      title,
      description,
      priority: sanitizePriority(record.priority),
      due_date: sanitizeDueDate(record.due_date),
    });
  }

  return tasks;
}

export async function POST(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof NextResponse) return auth;

  let body: Partial<BreakdownRequestBody>;
  try {
    const parsed: unknown = await req.json();
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: "Dữ liệu yêu cầu không hợp lệ." },
        { status: 400 }
      );
    }
    body = parsed as Partial<BreakdownRequestBody>;
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu JSON không hợp lệ." },
      { status: 400 }
    );
  }

  const projectName =
    typeof body.projectName === "string" ? body.projectName.trim() : "";
  if (!projectName) {
    return NextResponse.json(
      { error: "Tên dự án (projectName) không được để trống." },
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

  const description =
    typeof body.description === "string" ? body.description.trim() : "";
  const deadline =
    typeof body.deadline === "string" && body.deadline.trim()
      ? body.deadline.trim()
      : null;
  const today = new Date().toISOString().slice(0, 10);

  const prompt = [
    "Bạn là trợ lý quản lý dự án học tập cho sinh viên đại học.",
    `Hôm nay là ngày ${today}.`,
    `Hãy chia nhỏ dự án "${projectName}" thành từ 5 đến 8 công việc cụ thể bằng tiếng Việt.`,
    description ? `Mô tả dự án: ${description}` : "",
    deadline
      ? `Hạn chót dự án: ${deadline}. Các ngày due_date phải có định dạng YYYY-MM-DD và nằm trong khoảng từ hôm nay đến trước hoặc bằng hạn chót.`
      : "Nếu dự án không có hạn chót cụ thể, bạn có thể gợi ý due_date hợp lý theo định dạng YYYY-MM-DD (hoặc null nếu không cần thiết).",
    'Trả về một mảng JSON, mỗi phần tử có đúng cấu trúc: {"title": string, "description": string, "priority": "low" | "medium" | "high", "due_date": string | null}.',
  ]
    .filter(Boolean)
    .join("\n");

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
    const tasks = sanitizeTasks(parsedJson);

    return NextResponse.json({ tasks });
  } catch (error) {
    console.error("AI breakdown error:", error instanceof Error ? error.message : error);
    return NextResponse.json(
      { error: "Không thể tạo danh sách công việc bằng AI. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
