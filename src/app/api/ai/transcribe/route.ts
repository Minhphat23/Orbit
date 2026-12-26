import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/apiAuth";

const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 8000;

type SupportedAudioMimeType =
  | "audio/webm"
  | "audio/mp4"
  | "audio/ogg"
  | "audio/mpeg"
  | "audio/wav";

function isAllowedSupabaseAudioUrl(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  return (
    url.protocol === "https:" &&
    host.endsWith(".supabase.co") &&
    host.length > ".supabase.co".length
  );
}

function inferAudioMimeType(
  contentTypeHeader: string | null,
  pathname: string
): SupportedAudioMimeType {
  const rawType = (contentTypeHeader ?? "").split(";")[0].trim().toLowerCase();

  if (rawType === "audio/webm" || rawType === "video/webm") return "audio/webm";
  if (
    rawType === "audio/mp4" ||
    rawType === "audio/x-m4a" ||
    rawType === "audio/m4a" ||
    rawType === "audio/aac"
  ) {
    return "audio/mp4";
  }
  if (rawType === "audio/ogg" || rawType === "application/ogg") {
    return "audio/ogg";
  }
  if (rawType === "audio/mpeg" || rawType === "audio/mp3") {
    return "audio/mpeg";
  }
  if (
    rawType === "audio/wav" ||
    rawType === "audio/x-wav" ||
    rawType === "audio/wave"
  ) {
    return "audio/wav";
  }

  const lowerPath = pathname.toLowerCase();
  if (lowerPath.endsWith(".webm")) return "audio/webm";
  if (lowerPath.endsWith(".mp4") || lowerPath.endsWith(".m4a")) {
    return "audio/mp4";
  }
  if (lowerPath.endsWith(".ogg") || lowerPath.endsWith(".oga")) {
    return "audio/ogg";
  }
  if (lowerPath.endsWith(".mp3") || lowerPath.endsWith(".mpeg")) {
    return "audio/mpeg";
  }
  if (lowerPath.endsWith(".wav")) return "audio/wav";

  return "audio/webm";
}

async function readAudioWithinLimit(
  response: Response
): Promise<Uint8Array | null> {
  const contentLength = response.headers.get("content-length");
  if (contentLength) {
    const parsedLength = Number.parseInt(contentLength, 10);
    if (Number.isFinite(parsedLength) && parsedLength > MAX_AUDIO_BYTES) {
      return null;
    }
  }

  if (!response.body) {
    const buf = new Uint8Array(await response.arrayBuffer());
    return buf.byteLength > MAX_AUDIO_BYTES ? null : buf;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      totalBytes += value.byteLength;
      if (totalBytes > MAX_AUDIO_BYTES) {
        return null;
      }
      chunks.push(value);
    }
  } finally {
    void reader.cancel().catch(() => {});
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return combined;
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

  let audioUrl = "";
  try {
    const body = (await request.json()) as { audioUrl?: unknown };
    if (typeof body?.audioUrl === "string") {
      audioUrl = body.audioUrl.trim();
    }
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu JSON không hợp lệ." },
      { status: 400 }
    );
  }

  if (!audioUrl) {
    return NextResponse.json(
      { error: "Vui lòng cung cấp đường dẫn tệp ghi âm." },
      { status: 400 }
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(audioUrl);
  } catch {
    return NextResponse.json(
      { error: "Đường dẫn ghi âm không hợp lệ." },
      { status: 400 }
    );
  }

  if (!isAllowedSupabaseAudioUrl(parsedUrl)) {
    return NextResponse.json(
      { error: "Chỉ hỗ trợ tệp ghi âm HTTPS từ Supabase." },
      { status: 400 }
    );
  }

  let audioBytes: Uint8Array | null = null;
  let mimeType: SupportedAudioMimeType = "audio/webm";

  try {
    const audioResponse = await fetch(parsedUrl.toString(), {
      method: "GET",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    const finalUrl = audioResponse.url || parsedUrl.toString();
    let finalParsed: URL;
    try {
      finalParsed = new URL(finalUrl);
    } catch {
      return NextResponse.json(
        { error: "Đường dẫn phản hồi không hợp lệ." },
        { status: 400 }
      );
    }

    if (!isAllowedSupabaseAudioUrl(finalParsed)) {
      return NextResponse.json(
        { error: "Chuyển hướng tới địa chỉ không được phép." },
        { status: 400 }
      );
    }

    if (!audioResponse.ok) {
      return NextResponse.json(
        {
          error: `Không thể tải tệp ghi âm (HTTP ${audioResponse.status}).`,
        },
        { status: 422 }
      );
    }

    mimeType = inferAudioMimeType(
      audioResponse.headers.get("content-type"),
      finalParsed.pathname
    );
    audioBytes = await readAudioWithinLimit(audioResponse);
  } catch (err) {
    const message =
      err instanceof Error && err.name === "TimeoutError"
        ? "Hết thời gian tải tệp ghi âm."
        : "Không thể tải tệp ghi âm để chuyển văn bản.";
    return NextResponse.json({ error: message }, { status: 502 });
  }

  if (!audioBytes) {
    return NextResponse.json(
      { error: "Tệp ghi âm vượt quá giới hạn tối đa 4MB." },
      { status: 413 }
    );
  }

  if (audioBytes.byteLength === 0) {
    return NextResponse.json(
      { error: "Tệp ghi âm rỗng." },
      { status: 400 }
    );
  }

  try {
    const base64 = Buffer.from(audioBytes).toString("base64");
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType, data: base64 } },
            {
              text: "Chuyển đoạn ghi âm này thành văn bản tiếng Việt ngắn gọn, chính xác (giữ nguyên ngôn ngữ gốc nếu không phải tiếng Việt). Chỉ trả về nội dung đã nghe được, không giải thích thêm.",
            },
          ],
        },
      ],
    });

    const transcript = response.text?.trim() || "";
    if (!transcript) {
      return NextResponse.json(
        { error: "Không nhận diện được nội dung từ đoạn ghi âm." },
        { status: 502 }
      );
    }

    return NextResponse.json({ transcript });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Lỗi gọi Orbit AI chuyển giọng nói thành văn bản.",
      },
      { status: 500 }
    );
  }
}
