import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/apiAuth";

export async function POST(request: Request) {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Máy chủ chưa cấu hình GEMINI_API_KEY." },
      { status: 500 }
    );
  }

  try {
    const body = (await request.json()) as {
      conversationTitle?: string;
      messages?: { sender: string; text: string }[];
    };
    const items = (body.messages ?? []).filter((m) => m.text?.trim()).slice(-40);
    if (items.length === 0) {
      return NextResponse.json(
        { error: "Chưa có đủ tin nhắn để tóm tắt." },
        { status: 400 }
      );
    }

    const transcript = items
      .map((m) => `${m.sender}: ${m.text}`)
      .join("\n");

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: `Bạn là Orbit AI — trợ lý trong ứng dụng nhắn tin Orbit.
Hãy tóm tắt ngắn gọn, súc tích bằng tiếng Việt cuộc trò chuyện "${body.conversationTitle || "Đoạn chat"}" theo 3 phần (nếu có):
- Chủ đề chính
- Quyết định / Lịch hẹn quan trọng
- Việc cần nhớ

Nội dung tin nhắn gần đây:
${transcript}`,
    });

    return NextResponse.json({
      summary: response.text?.trim() || "Không có nội dung tóm tắt.",
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Lỗi gọi Orbit AI tóm tắt.",
      },
      { status: 500 }
    );
  }
}
