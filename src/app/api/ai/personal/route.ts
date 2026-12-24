import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { requireApiUser } from "@/lib/aiAuth";
import type { MascotTone, Task } from "@/types/database";

type PersonalTask = Pick<Task, "title" | "status" | "priority" | "due_date">;

interface PersonalRequestBody {
  displayName?: string;
  mascotName?: string;
  mascotTone?: MascotTone;
  tasks?: PersonalTask[];
}

const TONE_GUIDE: Record<MascotTone, string> = {
  friendly: "thân thiện, ấm áp, động viên tích cực",
  strict: "nghiêm khắc, thẳng thắn, thúc giục hoàn thành đúng hạn",
  funny: "vui tính, hài hước kiểu bạn bè sinh viên, có thể dùng 1-2 emoji",
};

export async function POST(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof NextResponse) return auth;
  let body: PersonalRequestBody;
  try {
    const parsed: unknown = await req.json();
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: "Dữ liệu yêu cầu không hợp lệ." },
        { status: 400 }
      );
    }
    body = parsed as PersonalRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu JSON không hợp lệ." },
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

  const displayName = body.displayName?.trim() || "bạn";
  const mascotName = body.mascotName?.trim() || "Mochi";
  const tone: MascotTone =
    body.mascotTone && body.mascotTone in TONE_GUIDE
      ? body.mascotTone
      : "friendly";
  const tasks = Array.isArray(body.tasks) ? body.tasks.slice(0, 25) : [];
  const today = new Date().toISOString().slice(0, 10);

  const prompt = [
    `Bạn là linh vật AI tên "${mascotName}", nói chuyện bằng tiếng Việt với phong cách ${TONE_GUIDE[tone]}.`,
    `Người dùng là sinh viên tên "${displayName}". Hôm nay là ${today}.`,
    tasks.length > 0
      ? `Đây là danh sách công việc chưa xong của ${displayName}:\n${JSON.stringify(tasks, null, 2)}`
      : `${displayName} hiện chưa có công việc nào đang chờ làm.`,
    "Hãy viết một lời nhắc siêu ngắn gọn (tối đa 120 từ) gồm:",
    "1. Nhắc việc sắp quá hạn hoặc đã quá hạn (nếu có).",
    "2. Gợi ý danh sách tối đa 3 việc nên làm trước hôm nay.",
  ].join("\n");

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: prompt,
    });

    return NextResponse.json({ message: response.text?.trim() ?? "" });
  } catch (error) {
    console.error(
      "AI personal assistant error:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      { error: "Linh vật AI tạm thời chưa phản hồi được. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
