import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/apiAuth";

interface RecentMessageInput {
  sender: string;
  text: string;
}

function parseRepliesJson(raw: string): string[] {
  let cleaned = raw.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }

  const tryParse = (input: string): string[] | null => {
    try {
      const parsed: unknown = JSON.parse(input);
      if (!Array.isArray(parsed)) return null;
      return parsed
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 3);
    } catch {
      return null;
    }
  };

  const direct = tryParse(cleaned);
  if (direct) return direct;

  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start !== -1 && end > start) {
    const sliced = tryParse(cleaned.slice(start, end + 1));
    if (sliced) return sliced;
  }

  return [];
}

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
      recentMessages?: RecentMessageInput[];
    };

    const items = (body.recentMessages ?? [])
      .filter((m) => m && typeof m.text === "string" && m.text.trim().length > 0)
      .slice(-12);

    if (items.length === 0) {
      return NextResponse.json({ replies: [] });
    }

    const transcript = items
      .map((m) => `${m.sender?.trim() || "Thành viên"}: ${m.text.trim()}`)
      .join("\n");

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: `Bạn là Orbit AI — trợ lý gợi ý trả lời nhanh trong ứng dụng nhắn tin Orbit.
Dựa vào các tin nhắn gần đây, hãy gợi ý đúng 3 câu trả lời nhanh tự nhiên, thân thiện bằng tiếng Việt để người dùng phản hồi tin nhắn mới nhất.
Yêu cầu nghiêm ngặt:
- Mỗi câu tối đa 8 từ.
- Chỉ trả về DUY NHẤT một mảng JSON hợp lệ gồm 3 chuỗi, không giải thích, không markdown.
Ví dụ: ["Ok nhé bạn!", "Để mình kiểm tra lại.", "Tối nay 7h nha."]

Tin nhắn gần đây:
${transcript}`,
    });

    const replies = parseRepliesJson(response.text ?? "");
    return NextResponse.json({ replies });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Lỗi gọi Orbit AI gợi ý trả lời.",
      },
      { status: 500 }
    );
  }
}
