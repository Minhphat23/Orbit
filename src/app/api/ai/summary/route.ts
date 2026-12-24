import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { requireApiUser } from "@/lib/aiAuth";
import type { Task } from "@/types/database";

type SummaryTask = Pick<Task, "title" | "status" | "priority" | "due_date">;

interface SummaryRequestBody {
  projectName: string;
  deadline?: string | null;
  tasks: SummaryTask[];
}

export async function POST(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof NextResponse) return auth;
  let body: Partial<SummaryRequestBody>;
  try {
    const parsed: unknown = await req.json();
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: "Dữ liệu yêu cầu không hợp lệ." },
        { status: 400 }
      );
    }
    body = parsed as Partial<SummaryRequestBody>;
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu JSON không hợp lệ." },
      { status: 400 }
    );
  }

  const projectName =
    typeof body.projectName === "string" ? body.projectName.trim() : "";
  if (!projectName || !Array.isArray(body.tasks)) {
    return NextResponse.json(
      { error: "Thiếu projectName hợp lệ hoặc danh sách tasks không phải mảng." },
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

  const deadline =
    typeof body.deadline === "string" && body.deadline.trim()
      ? body.deadline.trim()
      : null;
  const today = new Date().toISOString().slice(0, 10);

  const sanitizedTasks: SummaryTask[] = body.tasks
    .filter((item): item is SummaryTask => typeof item === "object" && item !== null)
    .map((item) => ({
      title: typeof item.title === "string" ? item.title.trim() : "",
      status: item.status,
      priority: item.priority,
      due_date: typeof item.due_date === "string" ? item.due_date : null,
    }))
    .filter((item) => item.title.length > 0);

  const prompt = [
    "Bạn là trợ lý quản lý dự án học tập cho sinh viên đại học.",
    `Hôm nay là ngày ${today}.`,
    `Hãy viết một báo cáo tiến độ ngắn gọn bằng tiếng Việt dưới dạng Markdown cho dự án "${projectName}".`,
    deadline ? `Hạn chót dự án: ${deadline}.` : "Dự án chưa có hạn chót cụ thể.",
    `Danh sách công việc hiện tại (${sanitizedTasks.length} công việc):`,
    JSON.stringify(sanitizedTasks, null, 2),
    "Báo cáo cần bao gồm:",
    "1. Tỷ lệ hoàn thành tổng thể (%) dựa trên số công việc có status là 'done'.",
    "2. Các công việc đã quá hạn hoặc sắp đến hạn (so sánh due_date với ngày hôm nay, bỏ qua các việc đã 'done').",
    "3. Top 3 việc ưu tiên cần hành động ngay trong tuần này.",
  ].join("\n");

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: prompt,
    });

    return NextResponse.json({ summary: response.text ?? "" });
  } catch (error) {
    console.error("AI summary error:", error instanceof Error ? error.message : error);
    return NextResponse.json(
      { error: "Không thể tạo báo cáo tiến độ bằng AI. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
