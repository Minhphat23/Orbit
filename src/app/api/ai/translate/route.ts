import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/apiAuth";

const MAX_TEXT_LENGTH = 1500;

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

  let text = "";
  try {
    const body = (await request.json()) as { text?: unknown };
    if (typeof body?.text === "string") {
      text = body.text.trim();
    }
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu JSON không hợp lệ." },
      { status: 400 }
    );
  }

  if (!text) {
    return NextResponse.json(
      { error: "Vui lòng nhập nội dung cần dịch." },
      { status: 400 }
    );
  }

  if (text.length > MAX_TEXT_LENGTH) {
    return NextResponse.json(
      { error: `Nội dung dịch tối đa ${MAX_TEXT_LENGTH} ký tự.` },
      { status: 400 }
    );
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: `Bạn là Orbit AI — trợ lý dịch thuật trong ứng dụng nhắn tin Orbit.
Nhiệm vụ:
- Nếu văn bản sau KHÔNG phải tiếng Việt, hãy dịch tự nhiên, chuẩn ngữ cảnh sang tiếng Việt.
- Nếu văn bản sau ĐÃ là tiếng Việt, hãy dịch tự nhiên, chuẩn ngữ cảnh sang tiếng Anh.
- Chỉ trả về DUY NHẤT phần văn bản đã dịch, không thêm dấu ngoặc kép, không giải thích thêm.

Văn bản cần dịch:
${text}`,
    });

    const translated = response.text?.trim() || "";
    if (!translated) {
      return NextResponse.json(
        { error: "Không nhận được kết quả dịch từ Orbit AI." },
        { status: 502 }
      );
    }

    return NextResponse.json({ translated });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Lỗi gọi Orbit AI dịch thuật.",
      },
      { status: 500 }
    );
  }
}
