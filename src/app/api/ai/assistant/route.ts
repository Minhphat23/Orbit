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
      prompt?: string;
      context?: string;
    };
    const prompt = body.prompt?.trim();
    if (!prompt) {
      return NextResponse.json(
        { error: "Vui lòng nhập câu hỏi cho Orbit AI." },
        { status: 400 }
      );
    }

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: `Bạn là Orbit AI — trợ lý thông minh tích hợp trong ứng dụng nhắn tin Orbit.
Hãy trả lời tự nhiên, ngắn gọn, lịch sự bằng tiếng Việt (trừ khi người dùng hỏi bằng ngôn ngữ khác).
Ngữ cảnh cuộc trò chuyện hiện tại: ${body.context || "Chat cá nhân"}.

Câu hỏi của người dùng:
${prompt}`,
    });

    return NextResponse.json({
      reply: response.text?.trim() || "Mình chưa hiểu rõ câu hỏi, bạn hỏi lại nhé.",
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Lỗi gọi Orbit AI.",
      },
      { status: 500 }
    );
  }
}
