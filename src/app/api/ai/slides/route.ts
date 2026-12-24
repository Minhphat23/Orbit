import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { requireApiUser } from "@/lib/aiAuth";

interface SlideTaskInput {
  title: string;
  status: string;
}

interface SlidesRequestBody {
  projectName: string;
  description?: string;
  tasks: SlideTaskInput[];
  memberNames: string[];
}

const STATUS_LABEL: Record<string, string> = {
  todo: "Chưa làm",
  doing: "Đang làm",
  done: "Đã xong",
};

export async function POST(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof NextResponse) return auth;
  let body: Partial<SlidesRequestBody>;
  try {
    const parsed: unknown = await req.json();
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: "Dữ liệu yêu cầu không hợp lệ." },
        { status: 400 }
      );
    }
    body = parsed as Partial<SlidesRequestBody>;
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

  const tasks: SlideTaskInput[] = Array.isArray(body.tasks)
    ? body.tasks
        .filter(
          (item): item is SlideTaskInput =>
            typeof item === "object" &&
            item !== null &&
            typeof (item as Partial<SlideTaskInput>).title === "string"
        )
        .map((item) => ({
          title: item.title.trim(),
          status: typeof item.status === "string" ? item.status.trim() : "todo",
        }))
        .filter((item) => item.title.length > 0)
    : [];

  const memberNames: string[] = Array.isArray(body.memberNames)
    ? body.memberNames
        .filter((name): name is string => typeof name === "string")
        .map((name) => name.trim())
        .filter(Boolean)
    : [];

  const taskSummary =
    tasks.length > 0
      ? tasks
          .slice(0, 40)
          .map(
            (t, idx) =>
              `${idx + 1}. ${t.title} [${STATUS_LABEL[t.status] ?? t.status}]`
          )
          .join("\n")
      : "Chưa có đầu việc cụ thể.";

  const memberSummary =
    memberNames.length > 0
      ? memberNames.join(", ")
      : "Chưa có danh sách thành viên (hãy chia theo vai trò Thuyết trình 1, 2, 3...)";

  const prompt = [
    "Bạn là cố vấn kỹ năng thuyết trình học thuật cho sinh viên đại học.",
    `Tên dự án: "${projectName}"`,
    description ? `Mô tả dự án: ${description}` : "",
    `Danh sách thành viên nhóm: ${memberSummary}`,
    "Danh sách công việc & tiến độ hiện tại:",
    taskSummary,
    "",
    "Hãy lập dàn ý bài thuyết trình bảo vệ dự án gồm 8 đến 10 slide bằng tiếng Việt dưới dạng Markdown mạch lạc, chuyên nghiệp.",
    "Yêu cầu bắt buộc:",
    "1. Tóm tắt phân công người thuyết trình hợp lý cho các thành viên dựa trên danh sách trên (ghi rõ ai nói phần nào và thời lượng dự kiến).",
    "2. Với từng slide (Slide 1 -> Slide 8/10), ghi rõ:",
    "   - **Tiêu đề Slide**",
    "   - **Người phụ trách:** [Tên thành viên]",
    "   - **Nội dung chính trên Slide:** (bullet súc tích, không nhồi chữ, gợi ý hình ảnh/biểu đồ minh họa).",
    "   - **Lời thoại gợi ý (Speaker Script):** (2-4 câu tự nhiên để nói trước hội đồng).",
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: prompt,
    });

    const result = response.text?.trim() ?? "";
    if (!result) {
      return NextResponse.json(
        { error: "AI chưa trả về dàn ý slide. Vui lòng thử lại." },
        { status: 500 }
      );
    }

    return NextResponse.json({ result });
  } catch (error) {
    console.error(
      "AI slides error:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      { error: "Không thể tạo dàn ý slide bằng AI. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
