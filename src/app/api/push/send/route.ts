import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/apiAuth";

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

let cachedAccessToken: { token: string; expiresAt: number } | null = null;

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

async function getGoogleAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedAccessToken && cachedAccessToken.expiresAt > now + 120) {
    return cachedAccessToken.token;
  }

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
  const signature = base64UrlEncode(signer.sign(sa.private_key));
  const assertion = `${unsigned}.${signature}`;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });

  const tokenJson = (await tokenRes.json()) as {
    access_token?: string;
    expires_in?: number;
    error_description?: string;
  };
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(
      tokenJson.error_description || "Không thể lấy Google OAuth token cho FCM."
    );
  }

  cachedAccessToken = {
    token: tokenJson.access_token,
    expiresAt: now + (tokenJson.expires_in ?? 3600),
  };
  return tokenJson.access_token;
}

export async function POST(request: Request) {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;

  const sa = parseServiceAccount();
  if (!sa) {
    return NextResponse.json({ sent: 0, skipped: "missing_fcm_config" });
  }

  const authHeader = request.headers.get("authorization") || "";
  const userJwt = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json({ sent: 0, skipped: "missing_supabase_config" });
  }

  try {
    const body = (await request.json()) as {
      conversationId?: string;
      title?: string;
      body?: string;
      senderName?: string;
      type?: "message" | "call";
    };

    const conversationId = body.conversationId?.trim();
    if (!conversationId) {
      return NextResponse.json({ sent: 0 });
    }

    // Use caller's JWT so RPC verifies caller is a conversation member
    const scopedSupabase = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${userJwt}` } },
    });

    const { data: targets, error: rpcErr } = await scopedSupabase.rpc(
      "get_conversation_push_tokens",
      { p_conv_id: conversationId }
    );

    if (rpcErr || !targets || !Array.isArray(targets) || targets.length === 0) {
      return NextResponse.json({ sent: 0 });
    }

    const accessToken = await getGoogleAccessToken(sa);
    const endpoint = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;

    const title = (body.title || body.senderName || "Orbit").slice(0, 80);
    const msgBody = (body.body || "Bạn có tin nhắn mới").slice(0, 180);
    const senderName = (body.senderName || title).slice(0, 60);
    const pushType = body.type === "call" ? "call" : "message";

    const results = await Promise.allSettled(
      (targets as { token: string }[]).map(async (row) => {
        // High-priority DATA-ONLY payload ensures Android wakes OrbitFirebaseMessagingService
        // even when Orbit is completely closed — enabling OS Notification + Android 11+ Bubble!
        const res = await fetch(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            message: {
              token: row.token,
              android: {
                priority: "HIGH",
              },
              data: {
                conversationId,
                title,
                body: msgBody,
                senderName,
                type: pushType,
              },
            },
          }),
        });
        return res.ok;
      })
    );

    const sent = results.filter(
      (r) => r.status === "fulfilled" && r.value
    ).length;

    return NextResponse.json({ sent });
  } catch (err) {
    return NextResponse.json(
      {
        sent: 0,
        error: err instanceof Error ? err.message : "FCM push failed",
      },
      { status: 200 }
    );
  }
}
