import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const RATE_WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 25;

// shortcut: in-memory per-instance rate limiter; upgrade to Redis/Upstash if scaling beyond free tier
const rateMap = new Map<string, { count: number; resetAt: number }>();

export async function requireApiUser(
  req: Request
): Promise<{ userId: string } | NextResponse> {
  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (!token) {
    return NextResponse.json(
      { error: "Bạn cần đăng nhập để sử dụng tính năng AI." },
      { status: 401 }
    );
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json(
      { error: "Máy chủ chưa cấu hình Supabase." },
      { status: 500 }
    );
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return NextResponse.json(
      { error: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Hãy tải lại trang." },
      { status: 401 }
    );
  }

  const uid = data.user.id;
  const now = Date.now();
  const bucket = rateMap.get(uid);
  if (!bucket || now > bucket.resetAt) {
    rateMap.set(uid, { count: 1, resetAt: now + RATE_WINDOW_MS });
  } else if (bucket.count >= MAX_REQUESTS_PER_WINDOW) {
    return NextResponse.json(
      { error: "Bạn gọi AI hơi nhanh, vui lòng đợi 1 phút rồi thử lại nhé." },
      { status: 429 }
    );
  } else {
    bucket.count += 1;
  }

  return { userId: uid };
}
