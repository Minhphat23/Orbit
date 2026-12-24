import { NextResponse } from "next/server";

interface WebhookNotifyRequestBody {
  webhookUrl: string;
  message: string;
}

export async function POST(req: Request) {
  let body: Partial<WebhookNotifyRequestBody>;
  try {
    const parsed: unknown = await req.json();
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: "Dữ liệu yêu cầu không hợp lệ." },
        { status: 400 }
      );
    }
    body = parsed as Partial<WebhookNotifyRequestBody>;
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu JSON không hợp lệ." },
      { status: 400 }
    );
  }

  const webhookUrl =
    typeof body.webhookUrl === "string" ? body.webhookUrl.trim() : "";
  const message =
    typeof body.message === "string" ? body.message.trim() : "";

  if (!webhookUrl.startsWith("https://")) {
    return NextResponse.json(
      { error: "Webhook URL phải bắt đầu bằng https://." },
      { status: 400 }
    );
  }

  try {
    const parsedUrl = new URL(webhookUrl);
    if (parsedUrl.protocol !== "https:") {
      return NextResponse.json(
        { error: "Webhook URL không hợp lệ." },
        { status: 400 }
      );
    }
  } catch {
    return NextResponse.json(
      { error: "Webhook URL không đúng định dạng." },
      { status: 400 }
    );
  }

  if (!message) {
    return NextResponse.json(
      { error: "Nội dung thông báo (message) không được để trống." },
      { status: 400 }
    );
  }

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: message,
        text: message,
      }),
    });

    if (!response.ok) {
      return NextResponse.json(
        {
          error: `Webhook trả về lỗi (HTTP ${response.status}).`,
        },
        { status: response.status >= 400 && response.status < 600 ? response.status : 502 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(
      "Webhook notify error:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      { error: "Không thể kết nối tới Webhook URL." },
      { status: 502 }
    );
  }
}
