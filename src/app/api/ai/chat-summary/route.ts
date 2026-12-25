import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { requireApiUser } from "@/lib/aiAuth";

interface ChatSummaryBody {
  conversationName?: string;
  messages?: Array<{ sender_name: string; content: string }>;
}

export async function POST(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof NextResponse) return auth;

  let body: ChatSummaryBody;
  try {
    const parsed: unknown = await req.json();
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
    }
    body = parsed as ChatSummaryBody;
  } catch {
    return NextResponse.json({ error: "JSON không hợp lệ." }, { status: 400 });
  }

  const messages = Array.isArray(body.messages)
    ? body.messages
        .filter((m) => m && typeof m.content === "string" && m.content.trim())
        .slice(-50)
    : [];

  if (messages.length === 0) {
    return NextResponse.json(
      { error: "Chưa có tin nhắn nào để tóm tắt." },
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

  const transcript = messages
    .map((m) => `${m.sender_name || "Thành viên"}: ${m.content.trim()}`)
    .join("\n");

  const prompt = [
    `Bạn là trợ lý AI của Kabanio SuperApp. Hãy tóm tắt cực ngắn gọn bằng tiếng Việt đoạn chat của "${body.conversationName || "Nhóm chat"}":`,
    transcript,
    "",
    "Trình bày gọn gồm 3 mục:",
    "1. Chủ đề chính nhóm vừa bàn.",
    "2. Các quyết định / lịch hẹn đã chốt (nếu có).",
    "3. Việc cần làm tiếp theo (gợi ý ai nên làm gì).",
  ].join("\n");

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: prompt,
    });
    return NextResponse.json({ summary: response.text?.trim() ?? "" });
  } catch (error) {
    console.error(
      "AI chat summary error:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      { error: "Không thể tóm tắt đoạn chat lúc này. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
