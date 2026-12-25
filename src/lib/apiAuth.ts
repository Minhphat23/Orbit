import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

const rateMap = new Map<string, { count: number; resetAt: number }>();
const MAX_REQ_PER_MINUTE = 25;

export async function requireApiUser(request: Request): Promise<
  | { ok: true; userId: string }
  | { ok: false; response: NextResponse }
> {
  const authHeader = request.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (!token) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Bạn cần đăng nhập để sử dụng Orbit AI." },
        { status: 401 }
      ),
    };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Máy chủ chưa cấu hình Supabase." },
        { status: 500 }
      ),
    };
  }

  const client = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." },
        { status: 401 }
      ),
    };
  }

  const userId = data.user.id;
  const now = Date.now();
  const bucket = rateMap.get(userId);
  if (!bucket || now > bucket.resetAt) {
    rateMap.set(userId, { count: 1, resetAt: now + 60_000 });
  } else if (bucket.count >= MAX_REQ_PER_MINUTE) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Bạn gửi yêu cầu AI hơi nhanh, vui lòng chờ 1 phút." },
        { status: 429 }
      ),
    };
  } else {
    bucket.count += 1;
  }

  return { ok: true, userId };
}
