import { supabase } from "@/lib/supabase";
import { awardUserXp } from "@/lib/v3";
import type {
  AnonymousFeedback,
  AvailabilitySlotRow,
  ProjectExpense,
  ProjectKudos,
} from "@/types/database";

export const DAILY_MOODS = [
  { id: "🚀 Sung sức", label: "Sung sức", emoji: "🚀" },
  { id: "🔥 Chạy deadline", label: "Chạy deadline", emoji: "🔥" },
  { id: "☕ Thư giãn", label: "Thư giãn", emoji: "☕" },
  { id: "😅 Hơi đuối", label: "Hơi đuối", emoji: "😅" },
] as const;

export const KUDOS_BADGES = [
  "🦸 Cứu bug phút 89",
  "🎨 Slide đẹp xỉu",
  "⚡ Đúng hạn chuẩn chỉnh",
  "🧠 Ý tưởng đỉnh",
  "💛 Nhiệt tình hết mình",
] as const;

// Mascot Evolution Aura by XP (Bronze -> Silver -> Gold -> Diamond)
export function getMascotEvolution(xp = 0): {
  tier: string;
  ringClass: string;
  badge: string;
} {
  if (xp >= 500) {
    return {
      tier: "Kim Cương",
      ringClass: "ring-4 ring-cyan-400 shadow-lg shadow-cyan-400/50",
      badge: "💎",
    };
  }
  if (xp >= 250) {
    return {
      tier: "Vàng",
      ringClass: "ring-4 ring-amber-400 shadow-lg shadow-amber-400/45",
      badge: "🥇",
    };
  }
  if (xp >= 100) {
    return {
      tier: "Bạc",
      ringClass: "ring-3 ring-slate-300 shadow-md shadow-slate-300/50",
      badge: "🥈",
    };
  }
  return {
    tier: "Đồng",
    ringClass: "ring-2 ring-orange-300/80",
    badge: "🥉",
  };
}

export async function saveDailyMood(
  userId: string,
  mood: string
): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const { error } = await supabase.from("profiles").upsert(
    {
      user_id: userId,
      daily_mood: mood,
      daily_mood_date: today,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );
  if (error) throw new Error(error.message);
}

export async function setLiveFocusStatus(
  userId: string | null,
  minutesFromNow: number
): Promise<void> {
  if (!userId) return;
  const focusUntil =
    minutesFromNow > 0
      ? new Date(Date.now() + minutesFromNow * 60 * 1000).toISOString()
      : null;
  try {
    await supabase.from("profiles").upsert(
      {
        user_id: userId,
        focus_until: focusUntil,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );
  } catch {
    // Non-blocking if v4_all.sql hasn't been run yet
  }
}

// --- Availability Grid ---
export async function listAvailability(
  projectId: string
): Promise<AvailabilitySlotRow[]> {
  const { data, error } = await supabase
    .from("availability_slots")
    .select("*")
    .eq("project_id", projectId);
  if (error) throw new Error(error.message);
  return ((data as AvailabilitySlotRow[] | null) ?? []).map((row) => ({
    ...row,
    slots: Array.isArray(row.slots) ? row.slots : [],
  }));
}

export async function saveMyAvailability(
  projectId: string,
  userId: string,
  slots: string[]
): Promise<void> {
  const { error } = await supabase.from("availability_slots").upsert(
    {
      project_id: projectId,
      user_id: userId,
      slots,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "project_id,user_id" }
  );
  if (error) throw new Error(error.message);
}

// --- Expense Splitter ---
export async function listExpenses(projectId: string): Promise<ProjectExpense[]> {
  const { data, error } = await supabase
    .from("project_expenses")
    .select("*")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return ((data as ProjectExpense[] | null) ?? []).map((e) => ({
    ...e,
    paid_by_ids: Array.isArray(e.paid_by_ids) ? e.paid_by_ids : [],
  }));
}

export async function addExpense(input: {
  project_id: string;
  payer_id: string;
  title: string;
  amount: number;
}): Promise<ProjectExpense> {
  const { data, error } = await supabase
    .from("project_expenses")
    .insert({
      ...input,
      title: input.title.trim(),
      paid_by_ids: [input.payer_id],
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return data as ProjectExpense;
}

export async function updateExpensePaidIds(
  id: string,
  paidByIds: string[]
): Promise<void> {
  const { error } = await supabase
    .from("project_expenses")
    .update({ paid_by_ids: paidByIds })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function deleteExpense(id: string): Promise<void> {
  const { error } = await supabase
    .from("project_expenses")
    .delete()
    .eq("id", id);
  if (error) throw new Error(error.message);
}

// --- Kudos ---
export async function listKudos(projectId: string): Promise<ProjectKudos[]> {
  const { data, error } = await supabase
    .from("project_kudos")
    .select("*")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) throw new Error(error.message);
  return (data as ProjectKudos[] | null) ?? [];
}

export async function sendKudos(input: {
  project_id: string;
  sender_id: string;
  receiver_id: string;
  badge: string;
  message: string;
}): Promise<ProjectKudos> {
  const { data: rpcData, error: rpcError } = await supabase.rpc(
    "send_project_kudos",
    {
      p_project_id: input.project_id,
      p_receiver_id: input.receiver_id,
      p_badge: input.badge,
      p_message: input.message.trim(),
    }
  );

  if (!rpcError && rpcData) {
    return rpcData as ProjectKudos;
  }

  if (rpcError && !rpcError.message.includes("send_project_kudos")) {
    throw new Error(rpcError.message);
  }

  // Fallback if v4_hotfix.sql hasn't been applied yet
  const { data, error } = await supabase
    .from("project_kudos")
    .insert({ ...input, message: input.message.trim() })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  void awardUserXp(input.receiver_id, 10);
  return data as ProjectKudos;
}

// --- Anonymous Midterm Feedback ---
export async function listAnonymousFeedback(
  projectId: string
): Promise<AnonymousFeedback[]> {
  const { data, error } = await supabase.rpc("list_anonymous_feedback", {
    p_project_id: projectId,
  });
  if (error) throw new Error(error.message);
  return (data as AnonymousFeedback[] | null) ?? [];
}

export async function submitAnonymousFeedback(input: {
  project_id: string;
  author_id: string;
  category: string;
  content: string;
}): Promise<void> {
  const { error } = await supabase.from("midterm_feedback").insert({
    ...input,
    content: input.content.trim(),
  });
  if (error) throw new Error(error.message);
}
