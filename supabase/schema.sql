-- Student Task & Group Project Manager (Wave 0 Schema)
-- Run this in Supabase SQL Editor.

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  deadline date,
  invite_code text not null unique,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  user_email text not null default '',
  role text not null check (role in ('leader', 'member')) default 'member',
  joined_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  description text not null default '',
  status text not null check (status in ('todo', 'doing', 'done')) default 'todo',
  priority text not null check (priority in ('low', 'medium', 'high')) default 'medium',
  assignee_id uuid references auth.users(id) on delete set null,
  due_date date,
  created_at timestamptz not null default now()
);

create table if not exists public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  user_email text not null default '',
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_project_members_user on public.project_members(user_id);
create index if not exists idx_tasks_project on public.tasks(project_id);
create index if not exists idx_task_comments_task on public.task_comments(task_id);

-- Enable Row Level Security (Wave 3 C2 hardens these to member-only policies)
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.tasks enable row level security;
alter table public.task_comments enable row level security;

-- shortcut: temporary authenticated-only RLS for local dev; replace with member-scoped policies in supabase/rls.sql (Wave 3 C2)
create policy "auth_all_projects" on public.projects
  for all to authenticated using (true) with check (true);
create policy "auth_all_members" on public.project_members
  for all to authenticated using (true) with check (true);
create policy "auth_all_tasks" on public.tasks
  for all to authenticated using (true) with check (true);
create policy "auth_all_comments" on public.task_comments
  for all to authenticated using (true) with check (true);
