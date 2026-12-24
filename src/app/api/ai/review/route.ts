import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { requireApiUser } from "@/lib/aiAuth";

interface ReviewRequestBody {
  taskTitle: string;
  taskDescription?: string;
  submissionText: string;
}

export async function POST(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof NextResponse) return auth;
  let body: Partial<ReviewRequestBody>;
  try {
    const parsed: unknown = await req.json();
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: "Dữ liệu yêu cầu không hợp lệ." },
        { status: 400 }
      );
    }
    body = parsed as Partial<ReviewRequestBody>;
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu JSON không hợp lệ." },
      { status: 400 }
    );
  }

  const taskTitle =
    typeof body.taskTitle === "string" ? body.taskTitle.trim() : "";
  const submissionText =
    typeof body.submissionText === "string" ? body.submissionText.trim() : "";

  if (!taskTitle || !submissionText) {
    return NextResponse.json(
      {
        error:
          "Tiêu đề công việc (taskTitle) và nội dung bài nộp (submissionText) không được để trống.",
      },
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

  const taskDescription =
    typeof body.taskDescription === "string" ? body.taskDescription.trim() : "";

  const prompt = [
    "Bạn là giảng viên/trợ giảng đại học đang chấm thử bản nháp bài nộp của sinh viên.",
    `Tên công việc: "${taskTitle}"`,
    taskDescription ? `Mô tả yêu cầu công việc: ${taskDescription}` : "",
    "Nội dung bản nháp bài nộp của sinh viên:",
    `"""\n${submissionText}\n"""`,
    "",
    "Hãy đánh giá bằng tiếng Việt ngắn gọn, rõ ràng, khích lệ nhưng thực tế theo đúng cấu trúc sau:",
    "1. Điểm dự kiến: X/10 (kèm nhận xét tổng quan 1-2 câu).",
    "2. Điểm mạnh: (liệt kê các ý làm tốt).",
    "3. Điểm thiếu / lỗi cần lưu ý: (nêu các thiếu sót, sai lệch hoặc phần chưa rõ).",
    "4. 3 gợi ý cải thiện cụ thể: (liệt kê đúng 3 hành động cụ thể để nâng điểm ngay).",
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: prompt,
    });

    const review = response.text?.trim() ?? "";
    if (!review) {
      return NextResponse.json(
        { error: "AI chưa trả về nội dung nhận xét. Vui lòng thử lại." },
        { status: 500 }
      );
    }

    return NextResponse.json({ review });
  } catch (error) {
    console.error(
      "AI review error:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      { error: "Không thể chấm thử bài nộp bằng AI. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
