import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { requireApiUser } from "@/lib/aiAuth";

interface ProofreadRequestBody {
  text: string;
}

export async function POST(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof NextResponse) return auth;
  let body: Partial<ProofreadRequestBody>;
  try {
    const parsed: unknown = await req.json();
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: "Dữ liệu yêu cầu không hợp lệ." },
        { status: 400 }
      );
    }
    body = parsed as Partial<ProofreadRequestBody>;
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu JSON không hợp lệ." },
      { status: 400 }
    );
  }

  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text) {
    return NextResponse.json(
      { error: "Nội dung văn bản (text) không được để trống." },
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
    "Bạn là biên tập viên học thuật tiếng Việt chuyên rà soát báo cáo đồ án, tiểu luận và khóa luận sinh viên.",
    "Đoạn văn bản cần rà soát:",
    `"""\n${text}\n"""`,
    "",
    "Hãy kiểm tra kỹ và trả về nhận xét bằng tiếng Việt dưới dạng Markdown theo đúng 4 mục sau:",
    "1. **Đánh giá văn phong học thuật**: Nhận xét mức độ khách quan, trang trọng, mạch lạc (chỉ ra chỗ dùng văn nói, đại từ nhân xưng chưa chuẩn hoặc câu quá dài/lủng củng).",
    "2. **Lỗi chính tả & ngữ pháp**: Liệt kê cụ thể các lỗi chính tả, dấu câu, lỗi diễn đạt kèm cách sửa.",
    "3. **Cảnh báo lặp ý / sáo rỗng / nguy cơ giống văn mẫu (đạo văn)**: Chỉ ra các cụm từ sáo rỗng, lặp từ quá nhiều hoặc đoạn có dấu hiệu copy-paste thiếu trích dẫn/diễn giải lại.",
    "4. **Bản viết lại sắc nét hơn**: Viết lại đoạn văn (hoặc các câu yếu nhất) theo văn phong học thuật chuẩn, súc tích và thuyết phục.",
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
        { error: "AI chưa trả về kết quả soát lỗi. Vui lòng thử lại." },
        { status: 500 }
      );
    }

    return NextResponse.json({ result });
  } catch (error) {
    console.error(
      "AI proofread error:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      { error: "Không thể soát lỗi văn bản bằng AI. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
