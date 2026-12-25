import { supabase } from "@/lib/supabase";

/**
 * Client-side image compression (~80–150KB WebP/JPEG) to keep Supabase Storage fast & within free tier.
 */
export async function compressImage(
  file: File,
  maxDimension = 1200,
  quality = 0.78
): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Không thể khởi tạo canvas nén ảnh.");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const tryEncode = (type: string) =>
    new Promise<Blob | null>((resolve) =>
      canvas.toBlob((blob) => resolve(blob), type, quality)
    );

  const webp = await tryEncode("image/webp");
  if (webp && webp.type === "image/webp") return webp;
  const jpeg = await tryEncode("image/jpeg");
  if (jpeg) return jpeg;
  throw new Error("Không thể nén ảnh.");
}

export async function uploadOrbitImage(
  userId: string,
  folder: "chat" | "avatars" | "backgrounds",
  file: File
): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Vui lòng chọn tệp hình ảnh hợp lệ.");
  }
  const maxDim = folder === "avatars" ? 512 : 1200;
  const blob = await compressImage(file, maxDim, 0.78);
  const ext = blob.type === "image/webp" ? "webp" : "jpg";
  const path = `${userId}/${folder}/${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 8)}.${ext}`;

  const { error } = await supabase.storage.from("media").upload(path, blob, {
    contentType: blob.type,
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) {
    throw new Error(`Tải ảnh thất bại: ${error.message}`);
  }
  const { data } = supabase.storage.from("media").getPublicUrl(path);
  return data.publicUrl;
}

export async function uploadMultipleChatImages(
  userId: string,
  files: File[]
): Promise<string[]> {
  const limited = files.slice(0, 6);
  return Promise.all(
    limited.map((file) => uploadOrbitImage(userId, "chat", file))
  );
}

export async function uploadVoiceNote(
  userId: string,
  blob: Blob
): Promise<string> {
  if (blob.size > 4 * 1024 * 1024) {
    throw new Error("Tin nhắn thoại quá lớn (tối đa 4MB).");
  }
  const rawMime = (blob.type || "audio/webm").split(";")[0].trim().toLowerCase();
  const allowedAudio = new Set([
    "audio/webm",
    "audio/mp4",
    "audio/ogg",
    "audio/mpeg",
    "audio/wav",
  ]);
  const mime = allowedAudio.has(rawMime) ? rawMime : "audio/webm";
  const ext = mime.includes("mp4")
    ? "m4a"
    : mime.includes("ogg")
      ? "ogg"
      : "webm";
  const path = `${userId}/voice/${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 8)}.${ext}`;

  const { error } = await supabase.storage.from("media").upload(path, blob, {
    contentType: mime,
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) {
    throw new Error(`Tải tin nhắn thoại thất bại: ${error.message}`);
  }
  const { data } = supabase.storage.from("media").getPublicUrl(path);
  return data.publicUrl;
}

export async function uploadChatFile(
  userId: string,
  file: File
): Promise<{ url: string; name: string; size: number }> {
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("Tệp đính kèm tối đa 10MB.");
  }
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
  const path = `${userId}/files/${Date.now()}_${safeName}`;
  const contentType = file.type || "application/octet-stream";

  const { error } = await supabase.storage.from("media").upload(path, file, {
    contentType,
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) {
    throw new Error(
      `Tải tệp thất bại (${error.message}). Hãy đảm bảo đã chạy orbit_v2.sql trên Supabase.`
    );
  }
  const { data } = supabase.storage.from("media").getPublicUrl(path);
  return { url: data.publicUrl, name: file.name, size: file.size };
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
