import { supabase } from "@/lib/supabase";
import type { Project, ProjectWithProgress, TaskStatus } from "@/types/database";

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateInviteCode(length = 6): string {
  let code = "";
  for (let i = 0; i < length; i += 1) {
    const idx = Math.floor(Math.random() * INVITE_ALPHABET.length);
    code += INVITE_ALPHABET[idx];
  }
  return code;
}

export async function listUserProjects(
  userId: string
): Promise<ProjectWithProgress[]> {
  const { data: memberships, error: membershipError } = await supabase
    .from("project_members")
    .select("project_id")
    .eq("user_id", userId);

  if (membershipError) {
    throw new Error(membershipError.message);
  }

  const projectIds = (memberships ?? []).map(
    (m) => m.project_id as string
  );
  if (projectIds.length === 0) {
    return [];
  }

  const { data: projects, error: projectsError } = await supabase
    .from("projects")
    .select("*")
    .in("id", projectIds)
    .order("created_at", { ascending: false });

  if (projectsError) {
    throw new Error(projectsError.message);
  }

  const { data: tasks, error: tasksError } = await supabase
    .from("tasks")
    .select("project_id, status")
    .in("project_id", projectIds);

  if (tasksError) {
    throw new Error(tasksError.message);
  }

  const countsByProject = new Map<string, { total: number; done: number }>();
  for (const task of tasks ?? []) {
    const pid = task.project_id as string;
    const status = task.status as TaskStatus;
    const current = countsByProject.get(pid) ?? { total: 0, done: 0 };
    current.total += 1;
    if (status === "done") {
      current.done += 1;
    }
    countsByProject.set(pid, current);
  }

  return ((projects ?? []) as Project[]).map((project) => {
    const counts = countsByProject.get(project.id) ?? { total: 0, done: 0 };
    const progress =
      counts.total > 0 ? Math.round((counts.done / counts.total) * 100) : 0;

    return {
      ...project,
      total_tasks: counts.total,
      done_tasks: counts.done,
      progress,
    };
  });
}

export interface CreateProjectInput {
  name: string;
  description?: string;
  deadline?: string | null;
  userId: string;
  userEmail: string;
}

export async function createProject(
  input: CreateProjectInput
): Promise<Project> {
  const name = input.name.trim();
  if (!name) {
    throw new Error("Tên dự án không được để trống.");
  }

  const description = input.description?.trim() ?? "";
  const deadline = input.deadline ? input.deadline : null;

  let createdProject: Project | null = null;
  let lastErrorMessage = "Không thể tạo dự án.";

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const inviteCode = generateInviteCode();
    const { data, error } = await supabase
      .from("projects")
      .insert({
        name,
        description,
        deadline,
        invite_code: inviteCode,
        owner_id: input.userId,
      })
      .select("*")
      .single();

    if (!error && data) {
      createdProject = data as Project;
      break;
    }

    lastErrorMessage = error?.message ?? lastErrorMessage;
    if (error?.code !== "23505") {
      throw new Error(lastErrorMessage);
    }
  }

  if (!createdProject) {
    throw new Error(lastErrorMessage);
  }

  const { error: memberError } = await supabase.from("project_members").insert({
    project_id: createdProject.id,
    user_id: input.userId,
    user_email: input.userEmail,
    role: "leader",
  });

  if (memberError) {
    throw new Error(memberError.message);
  }

  return createdProject;
}

export async function joinProjectByCode(
  inviteCode: string,
  userId: string,
  userEmail: string
): Promise<Project> {
  const normalizedCode = inviteCode.trim().toUpperCase();
  if (!normalizedCode) {
    throw new Error("Vui lòng nhập mã mời.");
  }

  // Prefer hardened SECURITY DEFINER RPC (from supabase/rls.sql) so non-members can't list projects.
  const { data: rpcProject, error: rpcError } = await supabase.rpc(
    "join_project_by_code",
    { p_invite_code: normalizedCode }
  );

  if (!rpcError && rpcProject) {
    return rpcProject as Project;
  }

  // Fallback for local dev if only schema.sql (without rls.sql) was run.
  if (rpcError && !rpcError.message.includes("join_project_by_code")) {
    throw new Error(rpcError.message);
  }

  const { data: project, error: findError } = await supabase
    .from("projects")
    .select("*")
    .eq("invite_code", normalizedCode)
    .maybeSingle();

  if (findError) {
    throw new Error(findError.message);
  }

  if (!project) {
    throw new Error("Không tìm thấy dự án với mã mời này.");
  }

  const typedProject = project as Project;

  const { data: existingMember, error: checkError } = await supabase
    .from("project_members")
    .select("project_id")
    .eq("project_id", typedProject.id)
    .eq("user_id", userId)
    .maybeSingle();

  if (checkError) {
    throw new Error(checkError.message);
  }

  if (!existingMember) {
    const { error: joinError } = await supabase.from("project_members").insert({
      project_id: typedProject.id,
      user_id: userId,
      user_email: userEmail,
      role: "member",
    });

    if (joinError && joinError.code !== "23505") {
      throw new Error(joinError.message);
    }
  }

  return typedProject;
}

export async function leaveProject(
  projectId: string,
  userId: string
): Promise<void> {
  const { error } = await supabase
    .from("project_members")
    .delete()
    .eq("project_id", projectId)
    .eq("user_id", userId);

  if (error) {
    throw new Error(error.message);
  }
}

export async function deleteProject(projectId: string): Promise<void> {
  const { error } = await supabase.from("projects").delete().eq("id", projectId);

  if (error) {
    throw new Error(error.message);
  }
}
