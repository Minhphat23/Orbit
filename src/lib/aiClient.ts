import { supabase } from "@/lib/supabase";

export async function callOrbitAi<T>(
  endpoint: string,
  body: Record<string, unknown>
): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error("Bạn cần đăng nhập để sử dụng Orbit AI.");
  }

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      (json as { error?: string }).error || "Orbit AI tạm thời bận, thử lại sau."
    );
  }
  return json as T;
}
