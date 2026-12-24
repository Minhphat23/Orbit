export type MemberRole = "leader" | "co_leader" | "member";
export type TaskStatus = "todo" | "doing" | "done";
export type TaskPriority = "low" | "medium" | "high";
export type ThemeId =
  | "liquid-glass"
  | "minimal-light"
  | "midnight-dark"
  | "pastel-bloom";
export type MascotPresetId = "cat" | "fox" | "owl" | "robot" | "dragon";
export type MascotTone = "friendly" | "strict" | "funny";

export interface UserProfile {
  user_id: string;
  username: string;
  avatar_url: string;
  xp?: number;
  streak_days?: number;
  last_active_date?: string | null;
  updated_at: string;
}

export interface UserPreferences {
  user_id: string;
  theme: ThemeId;
  ai_mascot: string;
  ai_mascot_name: string;
  ai_mascot_tone: MascotTone;
  ai_mascot_image: string;
  updated_at: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  deadline: string | null;
  invite_code: string;
  owner_id: string;
  pinned_announcement?: string;
  shared_notes?: string;
  webhook_url?: string;
  created_at: string;
}

export interface ProjectMember {
  project_id: string;
  user_id: string;
  user_email: string;
  role: MemberRole;
  joined_at: string;
}

export interface Task {
  id: string;
  project_id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  assignee_id: string | null;
  due_date: string | null;
  created_at: string;
}

export interface TaskComment {
  id: string;
  task_id: string;
  user_id: string;
  user_email: string;
  content: string;
  created_at: string;
}

export interface ProjectWithProgress extends Project {
  total_tasks: number;
  done_tasks: number;
  progress: number;
}

export interface RoleVote {
  project_id: string;
  voter_id: string;
  candidate_id: string;
  created_at: string;
}

export interface TaskAttachment {
  id: string;
  task_id: string;
  uploader_id: string;
  file_name: string;
  file_path: string;
  file_size: number;
  mime_type: string;
  created_at: string;
}

export interface ActivityLog {
  id: string;
  project_id: string;
  actor_id: string;
  actor_name: string;
  action: string;
  created_at: string;
}

export interface TaskSubtask {
  id: string;
  task_id: string;
  title: string;
  done: boolean;
  created_at: string;
}

export interface ProjectResource {
  id: string;
  project_id: string;
  title: string;
  url: string;
  category: string;
  added_by: string;
  created_at: string;
}

export interface PeerReview {
  project_id: string;
  reviewer_id: string;
  reviewee_id: string;
  score: number;
  comment: string;
  updated_at: string;
}

export interface PeerReviewSummary {
  reviewee_id: string;
  avg_score: number;
  review_count: number;
}
