import { supabase } from "@/lib/supabase";
import type { RoleVote, TaskAttachment } from "@/types/database";

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10MB

export async function listRoleVotes(projectId: string): Promise<RoleVote[]> {
  const { data, error } = await supabase
    .from("role_votes")
    .select("*")
    .eq("project_id", projectId);

  if (error) {
    throw new Error(error.message);
  }
  return (data as RoleVote[] | null) ?? [];
}

export async function castCoLeaderVote(
  projectId: string,
  voterId: string,
  candidateId: string
): Promise<void> {
  const { error } = await supabase.from("role_votes").upsert(
    {
      project_id: projectId,
      voter_id: voterId,
      candidate_id: candidateId,
    },
    { onConflict: "project_id,voter_id" }
  );

  if (error) {
    throw new Error(error.message);
  }
}

export async function appointCoLeader(
  projectId: string,
  targetUserId: string
): Promise<void> {
  const { error } = await supabase.rpc("appoint_co_leader", {
    p_project_id: projectId,
    p_target_user_id: targetUserId,
  });

  if (error) {
    throw new Error(error.message);
  }
}

export async function demoteCoLeader(
  projectId: string,
  targetUserId: string
): Promise<void> {
  const { error } = await supabase.rpc("demote_co_leader", {
    p_project_id: projectId,
    p_target_user_id: targetUserId,
  });

  if (error) {
    throw new Error(error.message);
  }
}

export async function transferLeadership(
  projectId: string,
  newLeaderId: string
): Promise<void> {
  const { error } = await supabase.rpc("transfer_project_leadership", {
    p_project_id: projectId,
    p_new_leader_id: newLeaderId,
  });

  if (error) {
    throw new Error(error.message);
  }
}

export async function applyCoLeaderVote(projectId: string): Promise<string> {
  const { data, error } = await supabase.rpc("apply_co_leader_vote", {
    p_project_id: projectId,
  });

  if (error) {
    throw new Error(error.message);
  }
  return String(data ?? "");
}

export async function listTaskAttachments(
  taskId: string
): Promise<TaskAttachment[]> {
  const { data, error } = await supabase
    .from("task_attachments")
    .select("*")
    .eq("task_id", taskId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(error.message);
  }
  return (data as TaskAttachment[] | null) ?? [];
}

export function getAttachmentPublicUrl(filePath: string): string {
  const { data } = supabase.storage.from("attachments").getPublicUrl(filePath);
  return data.publicUrl;
}

export async function uploadTaskAttachment(
  projectId: string,
  taskId: string,
  uploaderId: string,
  file: File
): Promise<TaskAttachment> {
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error("Tệp nộp bài phải nhỏ hơn 10MB.");
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const filePath = `${projectId}/${taskId}/${Date.now()}-${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from("attachments")
    .upload(filePath, file, { upsert: false });

  if (uploadError) {
    throw new Error(
      `Không tải được tệp lên Storage (hãy chạy supabase/v2_wave_b.sql): ${uploadError.message}`
    );
  }

  const { data, error: dbError } = await supabase
    .from("task_attachments")
    .insert({
      task_id: taskId,
      uploader_id: uploaderId,
      file_name: file.name,
      file_path: filePath,
      file_size: file.size,
      mime_type: file.type || "application/octet-stream",
    })
    .select("*")
    .single();

  if (dbError) {
    await supabase.storage.from("attachments").remove([filePath]);
    throw new Error(dbError.message);
  }

  return data as TaskAttachment;
}

export async function renameTaskAttachment(
  attachmentId: string,
  newName: string
): Promise<TaskAttachment> {
  const trimmed = newName.trim();
  if (!trimmed) {
    throw new Error("Tên tệp không được để trống.");
  }

  const { data, error } = await supabase
    .from("task_attachments")
    .update({ file_name: trimmed })
    .eq("id", attachmentId)
    .select("*")
    .single();

  if (error) {
    throw new Error(error.message);
  }
  return data as TaskAttachment;
}

export async function deleteTaskAttachment(
  attachment: TaskAttachment
): Promise<void> {
  const { error: dbError } = await supabase
    .from("task_attachments")
    .delete()
    .eq("id", attachment.id);

  if (dbError) {
    throw new Error(dbError.message);
  }

  await supabase.storage.from("attachments").remove([attachment.file_path]);
}
