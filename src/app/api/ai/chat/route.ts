import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { requireApiUser } from "@/lib/aiAuth";
import { APP_FEATURES_GUIDE } from "@/lib/appKnowledge";
import type { MascotTone, Task } from "@/types/database";

type ChatTask = Pick<Task, "title" | "status" | "priority" | "due_date">;

interface ChatMessage {
  role: "user" | "model";
  text: string;
}

interface ChatRequestBody {
  displayName?: string;
  mascotName?: string;
  mascotTone?: MascotTone;
  tasks?: ChatTask[];
  messages?: ChatMessage[];
}

const TONE_GUIDE: Record<MascotTone, string> = {
  friendly: "thân thiện, ấm áp, luôn động viên sinh viên",
  strict: "nghiêm khắc, thẳng thắn, tập trung vào hành động và đúng hạn",
  funny: "vui tính, hài hước kiểu bạn thân đại học, dùng ít emoji tự nhiên",
};

export async function POST(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof NextResponse) return auth;
  let body: ChatRequestBody;
  try {
    const parsed: unknown = await req.json();
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: "Dữ liệu yêu cầu không hợp lệ." },
        { status: 400 }
      );
    }
    body = parsed as ChatRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu JSON không hợp lệ." },
      { status: 400 }
    );
  }

  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  const messages = rawMessages
    .filter(
      (m): m is ChatMessage =>
        typeof m === "object" &&
        m !== null &&
        (m.role === "user" || m.role === "model") &&
        typeof m.text === "string" &&
        m.text.trim().length > 0
    )
    .slice(-10);

  if (messages.length === 0) {
    return NextResponse.json(
      { error: "Vui lòng nhập nội dung trò chuyện." },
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
  const tasks = Array.isArray(body.tasks) ? body.tasks.slice(0, 20) : [];
  const today = new Date().toISOString().slice(0, 10);

  const systemInstruction = [
    `Bạn là linh vật AI tên "${mascotName}", trợ lý học tập và đồ án cá nhân của sinh viên "${displayName}".`,
    `Phong cách trả lời: ${TONE_GUIDE[tone]}. Trả lời bằng tiếng Việt, ngắn gọn, dễ hiểu và thực tế.`,
    `Hôm nay là ${today}.`,
    tasks.length > 0
      ? `Danh sách việc chưa xong hiện tại của ${displayName}:\n${JSON.stringify(tasks)}`
      : `${displayName} hiện chưa có việc nào được gán chưa xong.`,
    "Nếu người dùng hỏi về đồ án, chia lịch học, giải thích khái niệm, cách làm việc hiệu quả, HOẶC hỏi cách dùng bất kỳ tính năng nào trong web Kabanio, hãy hướng dẫn chi tiết, chính xác theo tài liệu ứng dụng dưới đây:",
    APP_FEATURES_GUIDE,
  ].join("\n");

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: messages.map((m) => ({
        role: m.role,
        parts: [{ text: m.text }],
      })),
      config: {
        systemInstruction,
      },
    });

    return NextResponse.json({ reply: response.text?.trim() ?? "" });
  } catch (error) {
    console.error(
      "AI chat error:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      { error: "Linh vật AI tạm bận, bạn thử nhắn lại sau vài giây nhé." },
      { status: 500 }
    );
  }
}
