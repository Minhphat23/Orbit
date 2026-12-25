import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/apiAuth";

const MAX_HTML_BYTES = 64 * 1024;
const FETCH_TIMEOUT_MS = 4000;

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host) return true;

  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "::1" ||
    host === "[::1]" ||
    host === "0.0.0.0" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }

  if (
    host.startsWith("127.") ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    host.startsWith("169.254.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    return true;
  }

  return false;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_, num: string) => {
      const code = Number.parseInt(num, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/\s+/g, " ")
    .trim();
}

function extractMetaContent(html: string, key: string): string {
  const metaRegex = /<meta\b[^>]*>/gi;
  const target = key.toLowerCase();
  let match: RegExpExecArray | null;

  while ((match = metaRegex.exec(html)) !== null) {
    const tag = match[0];
    const attrMatch = tag.match(
      /\b(?:property|name)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i
    );
    const attrVal = (
      attrMatch?.[1] ??
      attrMatch?.[2] ??
      attrMatch?.[3] ??
      ""
    )
      .trim()
      .toLowerCase();

    if (attrVal !== target) continue;

    const contentMatch = tag.match(
      /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i
    );
    const raw =
      contentMatch?.[1] ?? contentMatch?.[2] ?? contentMatch?.[3] ?? "";
    if (raw.trim()) {
      return decodeHtmlEntities(raw);
    }
  }

  return "";
}

function extractTitleTag(html: string): string {
  const match = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (!match?.[1]) return "";
  return decodeHtmlEntities(match[1].replace(/<[^>]+>/g, ""));
}

async function readUpTo64Kb(response: Response): Promise<string> {
  if (!response.body) {
    const text = await response.text();
    return text.slice(0, MAX_HTML_BYTES);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (totalBytes < MAX_HTML_BYTES) {
      const { done, value } = await reader.read();
      if (done || !value) break;

      const remaining = MAX_HTML_BYTES - totalBytes;
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        totalBytes += remaining;
        break;
      }

      chunks.push(value);
      totalBytes += value.byteLength;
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

  return new TextDecoder("utf-8", { fatal: false }).decode(combined);
}

function resolvePreviewImage(rawImage: string, baseUrl: string): string {
  if (!rawImage) return "";
  try {
    const resolved = new URL(rawImage, baseUrl);
    if (resolved.protocol === "http:" || resolved.protocol === "https:") {
      return resolved.toString();
    }
  } catch {
    // ignore malformed image URLs
  }
  return "";
}

export async function POST(request: Request) {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;

  let rawUrl = "";
  try {
    const body = (await request.json()) as { url?: unknown };
    if (typeof body?.url === "string") {
      rawUrl = body.url.trim();
    }
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu JSON không hợp lệ." },
      { status: 400 }
    );
  }

  if (!rawUrl) {
    return NextResponse.json(
      { error: "Vui lòng cung cấp URL cần xem trước." },
      { status: 400 }
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    return NextResponse.json(
      { error: "URL không hợp lệ." },
      { status: 400 }
    );
  }

  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    return NextResponse.json(
      { error: "Chỉ hỗ trợ liên kết http:// hoặc https://." },
      { status: 400 }
    );
  }

  if (isBlockedHostname(parsedUrl.hostname)) {
    return NextResponse.json(
      { error: "Không thể truy cập địa chỉ nội bộ hoặc riêng tư." },
      { status: 400 }
    );
  }

  try {
    const response = await fetch(parsedUrl.toString(), {
      method: "GET",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        "User-Agent": "OrbitBot/1.0",
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
      },
    });

    const finalUrl = response.url || parsedUrl.toString();
    try {
      const finalParsed = new URL(finalUrl);
      if (isBlockedHostname(finalParsed.hostname)) {
        return NextResponse.json(
          { error: "Liên kết chuyển hướng tới địa chỉ không được phép." },
          { status: 400 }
        );
      }
    } catch {
      return NextResponse.json(
        { error: "Liên kết phản hồi không hợp lệ." },
        { status: 400 }
      );
    }

    if (!response.ok) {
      return NextResponse.json(
        { error: `Không thể tải liên kết (HTTP ${response.status}).` },
        { status: 422 }
      );
    }

    const html = await readUpTo64Kb(response);
    const title =
      extractMetaContent(html, "og:title") || extractTitleTag(html) || parsedUrl.hostname;
    const description =
      extractMetaContent(html, "og:description") ||
      extractMetaContent(html, "description");
    const rawImage = extractMetaContent(html, "og:image");
    const image = resolvePreviewImage(rawImage, finalUrl);
    const siteName =
      extractMetaContent(html, "og:site_name") || parsedUrl.hostname;

    return NextResponse.json({
      title,
      description,
      image,
      siteName,
      url: parsedUrl.toString(),
    });
  } catch (err) {
    const message =
      err instanceof Error && err.name === "TimeoutError"
        ? "Hết thời gian tải xem trước liên kết."
        : "Không thể lấy thông tin xem trước cho liên kết này.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
