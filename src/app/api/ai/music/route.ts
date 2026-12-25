import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { requireApiUser } from "@/lib/aiAuth";

export type MusicStyle = "lofi" | "pop" | "piano" | "chiptune";

interface MusicRequestBody {
  conversationName?: string;
  style?: MusicStyle;
  messages?: Array<{ sender_name: string; content: string }>;
}

interface SongNote {
  midi: number;
  startBeat: number;
  durationBeats: number;
}

interface SongLyric {
  line: string;
  startBeat: number;
}

export interface GeneratedSong {
  title: string;
  mood: string;
  bpm: number;
  style: MusicStyle;
  lyrics: SongLyric[];
  notes: SongNote[];
  bass: SongNote[];
}

const VALID_STYLES = new Set<MusicStyle>(["lofi", "pop", "piano", "chiptune"]);

const FALLBACK_MELODY: SongNote[] = [
  { midi: 60, startBeat: 0, durationBeats: 1 },
  { midi: 64, startBeat: 1, durationBeats: 1 },
  { midi: 67, startBeat: 2, durationBeats: 1.5 },
  { midi: 64, startBeat: 3.5, durationBeats: 0.5 },
  { midi: 69, startBeat: 4, durationBeats: 1.5 },
  { midi: 67, startBeat: 5.5, durationBeats: 0.5 },
  { midi: 64, startBeat: 6, durationBeats: 2 },
  { midi: 65, startBeat: 8, durationBeats: 1 },
  { midi: 64, startBeat: 9, durationBeats: 1 },
  { midi: 62, startBeat: 10, durationBeats: 2 },
  { midi: 67, startBeat: 12, durationBeats: 1 },
  { midi: 64, startBeat: 13, durationBeats: 1 },
  { midi: 60, startBeat: 14, durationBeats: 2 },
];

const FALLBACK_BASS: SongNote[] = [
  { midi: 48, startBeat: 0, durationBeats: 4 },
  { midi: 45, startBeat: 4, durationBeats: 4 },
  { midi: 41, startBeat: 8, durationBeats: 4 },
  { midi: 43, startBeat: 12, durationBeats: 4 },
];

function sanitizeNotes(raw: unknown, minMidi: number, maxMidi: number): SongNote[] {
  if (!Array.isArray(raw)) return [];
  const out: SongNote[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const rec = item as Record<string, unknown>;
    const midi = Number(rec.midi);
    const startBeat = Number(rec.startBeat);
    const durationBeats = Number(rec.durationBeats);
    if (
      !Number.isFinite(midi) ||
      !Number.isFinite(startBeat) ||
      !Number.isFinite(durationBeats)
    ) {
      continue;
    }
    out.push({
      midi: Math.max(minMidi, Math.min(maxMidi, Math.round(midi))),
      startBeat: Math.max(0, Math.min(64, startBeat)),
      durationBeats: Math.max(0.25, Math.min(8, durationBeats)),
    });
  }
  return out;
}

export async function POST(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof NextResponse) return auth;

  let body: MusicRequestBody;
  try {
    const parsed: unknown = await req.json();
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
    }
    body = parsed as MusicRequestBody;
  } catch {
    return NextResponse.json({ error: "JSON không hợp lệ." }, { status: 400 });
  }

  const messages = Array.isArray(body.messages)
    ? body.messages
        .filter((m) => m && typeof m.content === "string" && m.content.trim())
        .slice(-30)
    : [];

  if (messages.length === 0) {
    return NextResponse.json(
      { error: "Cần có ít nhất 1 tin nhắn trong khung chat để tạo nhạc." },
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

  const style: MusicStyle =
    body.style && VALID_STYLES.has(body.style) ? body.style : "lofi";

  const transcript = messages
    .map((m) => `${m.sender_name || "Bạn"}: ${m.content.trim()}`)
    .join("\n");

  const prompt = [
    `Bạn là nhạc sĩ AI sáng tạo. Dựa trên nội dung đoạn chat của "${body.conversationName || "Nhóm bạn"}", hãy sáng tác một bài hát ngắn 16 đến 24 phách theo phong cách "${style}" bằng tiếng Việt.`,
    "Đoạn chat:",
    transcript,
    "",
    "Trả về ĐÚNG 1 JSON object có cấu trúc sau:",
    `{
  "title": "Tên bài hát ngắn gọn, vui hoặc cảm xúc đúng nội dung chat",
  "mood": "Mô tả 3-5 từ về tâm trạng bài hát",
  "bpm": 96,
  "lyrics": [
    { "line": "Câu hát tiếng Việt có vần điệu (4 đến 6 câu)", "startBeat": 0 },
    { "line": "Câu hát tiếp theo...", "startBeat": 4 }
  ],
  "notes": [
    { "midi": 60, "startBeat": 0, "durationBeats": 1 }
  ],
  "bass": [
    { "midi": 48, "startBeat": 0, "durationBeats": 4 }
  ]
}`,
    "Yêu cầu âm nhạc: dùng thang âm Đô trưởng / La thứ (C major / A minor, các nốt MIDI trắng 60,62,64,65,67,69,71,72,74,76 cho notes và 41,43,45,48,50,52 cho bass), tạo ít nhất 18 nốt giai điệu mượt mà trải từ beat 0 đến beat 20, bpm trong khoảng 76-124.",
  ].join("\n");

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: prompt,
      config: { responseMimeType: "application/json" },
    });

    const parsed = JSON.parse(response.text?.trim() ?? "{}") as Record<
      string,
      unknown
    >;

    const rawBpm = Number(parsed.bpm);
    const bpm = Number.isFinite(rawBpm)
      ? Math.max(70, Math.min(136, Math.round(rawBpm)))
      : 96;

    const rawLyrics = Array.isArray(parsed.lyrics) ? parsed.lyrics : [];
    const lyrics: SongLyric[] = rawLyrics
      .filter(
        (l): l is Record<string, unknown> =>
          typeof l === "object" && l !== null && typeof (l as Record<string, unknown>).line === "string"
      )
      .map((l, idx) => ({
        line: String(l.line).trim(),
        startBeat: Number.isFinite(Number(l.startBeat))
          ? Math.max(0, Number(l.startBeat))
          : idx * 4,
      }))
      .filter((l) => l.line.length > 0);

    const notes = sanitizeNotes(parsed.notes, 55, 84);
    const bass = sanitizeNotes(parsed.bass, 36, 57);

    const song: GeneratedSong = {
      title:
        typeof parsed.title === "string" && parsed.title.trim()
          ? parsed.title.trim()
          : "Giai điệu từ khung chat",
      mood:
        typeof parsed.mood === "string" && parsed.mood.trim()
          ? parsed.mood.trim()
          : "Tươi vui & gần gũi",
      bpm,
      style,
      lyrics:
        lyrics.length > 0
          ? lyrics
          : [
              { line: "Tin nhắn bay qua giữa khung trời xanh", startBeat: 0 },
              { line: "Cùng nhau chạy deadline chẳng ngại chi", startBeat: 4 },
            ],
      notes: notes.length >= 6 ? notes : FALLBACK_MELODY,
      bass: bass.length >= 2 ? bass : FALLBACK_BASS,
    };

    return NextResponse.json({ song });
  } catch (error) {
    console.error(
      "AI music error:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      { error: "Không thể sáng tác nhạc lúc này. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
