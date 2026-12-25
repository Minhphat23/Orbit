import { supabase } from "@/lib/supabase";

/**
 * Compresses any photo on the client to <= ~150KB JPEG so 1GB Supabase Free Storage
 * comfortably holds ~8,000 chat photos / Locket moments for 100-1,000 users.
 */
export function compressImageToBlob(
  file: File,
  maxDim = 1080,
  quality = 0.76
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error("Chỉ hỗ trợ tệp hình ảnh (PNG, JPG, WebP)."));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Không đọc được tệp ảnh."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Tệp ảnh không hợp lệ."));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Trình duyệt không hỗ trợ nén ảnh."));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error("Không thể nén ảnh."));
              return;
            }
            resolve(blob);
          },
          "image/jpeg",
          quality
        );
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadCompressedMedia(
  userId: string,
  file: File,
  folder: "chat" | "group-avatar" | "chat-bg"
): Promise<string> {
  const maxDim = folder === "group-avatar" ? 512 : 1080;
  const blob = await compressImageToBlob(file, maxDim, 0.76);
  const filePath = `${userId}/${folder}-${Date.now()}.jpg`;

  const { error } = await supabase.storage
    .from("media")
    .upload(filePath, blob, { contentType: "image/jpeg", upsert: true });

  if (error) {
    throw new Error(
      `Không tải được ảnh (hãy chạy supabase/superapp_s1.sql): ${error.message}`
    );
  }

  const { data } = supabase.storage.from("media").getPublicUrl(filePath);
  return data.publicUrl;
}

export async function uploadVoiceNote(
  userId: string,
  blob: Blob
): Promise<string> {
  if (blob.size > 4 * 1024 * 1024) {
    throw new Error("Tin nhắn thoại quá lớn (tối đa 60 giây).");
  }
  const mime = blob.type || "audio/webm";
  const ext = mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm";
  const filePath = `${userId}/voice-${Date.now()}.${ext}`;

  const { error } = await supabase.storage
    .from("media")
    .upload(filePath, blob, { contentType: mime, upsert: false });

  if (error) {
    throw new Error(
      `Không tải được tin nhắn thoại (hãy chạy supabase/superapp_v7.sql): ${error.message}`
    );
  }

  const { data } = supabase.storage.from("media").getPublicUrl(filePath);
  return data.publicUrl;
}
