import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { requireApiUser } from "@/lib/aiAuth";

interface DefenseRequestBody {
  projectName: string;
  summary: string;
}

export async function POST(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof NextResponse) return auth;
  let body: Partial<DefenseRequestBody>;
  try {
    const parsed: unknown = await req.json();
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: "Dữ liệu yêu cầu không hợp lệ." },
        { status: 400 }
      );
    }
    body = parsed as Partial<DefenseRequestBody>;
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu JSON không hợp lệ." },
      { status: 400 }
    );
  }

  const projectName =
    typeof body.projectName === "string" ? body.projectName.trim() : "";
  const summary = typeof body.summary === "string" ? body.summary.trim() : "";

  if (!projectName || !summary) {
    return NextResponse.json(
      {
        error:
          "Tên dự án (projectName) và tóm tắt nội dung (summary) không được để trống.",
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

  const prompt = [
    "Bạn là một giảng viên đại học nghiêm khắc, giàu kinh nghiệm ngồi hội đồng chấm đồ án/tiểu luận bảo vệ.",
    `Tên đề tài / dự án: "${projectName}"`,
    "Tóm tắt nội dung dự án của nhóm sinh viên:",
    `"""\n${summary}\n"""`,
    "",
    "Hãy nhập vai giảng viên phản biện và trả về kết quả bằng tiếng Việt dưới dạng Markdown rõ ràng, gồm đúng 5 câu hỏi phản biện sâu sắc, thực tế và hay gặp nhất khi bảo vệ (bao gồm tính mới/tính cấp thiết, kiến trúc/phương pháp, xử lý ngoại lệ/rủi ro, đánh giá thực nghiệm/dữ liệu, và hướng phát triển/giới hạn).",
    "Với mỗi câu hỏi từ 1 đến 5, trình bày theo cấu trúc:",
    "### Câu hỏi X: [Nội dung câu hỏi sắc bén của giảng viên]",
    "- **Mục đích bẫy / Điểm thầy cô đang kiểm tra:** ...",
    "- **Gợi ý trả lời ăn điểm:** (ngắn gọn, súc tích, đi thẳng vào trọng tâm và dẫn chứng thuyết phục).",
  ].join("\n");

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: prompt,
    });

    const result = response.text?.trim() ?? "";
    if (!result) {
      return NextResponse.json(
        { error: "AI chưa trả về câu hỏi phản biện. Vui lòng thử lại." },
        { status: 500 }
      );
    }

    return NextResponse.json({ result });
  } catch (error) {
    console.error(
      "AI defense error:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      { error: "Không thể tạo bộ câu hỏi phản biện bằng AI. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
