import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/apiAuth";

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function parseServiceAccount(): ServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ServiceAccount>;
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
      return null;
    }
    return {
      project_id: parsed.project_id,
      client_email: parsed.client_email,
      private_key: parsed.private_key.replace(/\\n/g, "\n"),
    };
  } catch {
    return null;
  }
}

async function getAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    })
  );
  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  const assertion = `${unsigned}.${base64UrlEncode(signer.sign(sa.private_key))}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const json = (await res.json()) as {
    access_token?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token) {
    throw new Error(json.error_description || "Không thể lấy Google OAuth token.");
  }
  return json.access_token;
}

export async function POST(request: Request) {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;

  const sa = parseServiceAccount();
  if (!sa) {
    return NextResponse.json(
      { error: "Vercel chưa có biến FIREBASE_SERVICE_ACCOUNT_JSON hợp lệ." },
      { status: 500 }
    );
  }

  const authHeader = request.headers.get("authorization") || "";
  const userJwt = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json(
      { error: "Thiếu cấu hình Supabase." },
      { status: 500 }
    );
  }

  const scoped = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${userJwt}` } },
  });

  const { data: tokens, error: tokErr } = await scoped
    .from("push_tokens")
    .select("token")
    .eq("user_id", auth.userId);

  if (tokErr) {
    return NextResponse.json(
      { error: `Lỗi đọc bảng push_tokens: ${tokErr.message}` },
      { status: 500 }
    );
  }

  if (!tokens || tokens.length === 0) {
    return NextResponse.json(
      {
        error:
          "Tài khoản này chưa có FCM Token thiết bị nào trên Supabase. Hãy cài & mở bản Orbit.apk mới nhất rồi thử lại.",
      },
      { status: 400 }
    );
  }

  const reqBody = (await request.json().catch(() => ({}))) as {
    avatarUrl?: string;
    senderName?: string;
  };

  try {
    const accessToken = await getAccessToken(sa);
    const endpoint = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;

    let sent = 0;
    let lastError = "";
    for (const row of tokens as { token: string }[]) {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: {
            token: row.token,
            android: { priority: "HIGH" },
            data: {
              conversationId: "test",
              title: reqBody.senderName || "Orbit",
              senderName: reqBody.senderName || "Orbit",
              avatarUrl: reqBody.avatarUrl || "",
              body: "Bong bóng chat & Thông báo đẩy đã hoạt động 100%!",
              type: "message",
            },
          },
        }),
      });
      if (res.ok) {
        sent += 1;
      } else {
        lastError = await res.text().catch(() => `HTTP ${res.status}`);
      }
    }

    if (sent === 0) {
      return NextResponse.json(
        { error: `Firebase từ chối gửi: ${lastError.slice(0, 180)}` },
        { status: 502 }
      );
    }

    return NextResponse.json({ sent, total: tokens.length });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi gửi test push." },
      { status: 500 }
    );
  }
}
