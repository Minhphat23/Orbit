-- StudyFlow AI — v3 Complete Migration (All 15 v3 Features in ONE file)
-- Run this in Supabase SQL Editor AFTER v2_wave_c.sql.

-- 1. Extend projects with pinned announcement, shared notes, and webhook_url
alter table public.projects
  add column if not exists pinned_announcement text not null default '',
  add column if not exists shared_notes text not null default '',
  add column if not exists webhook_url text not null default '';

-- 2. Extend profiles with XP & Streak gamification
alter table public.profiles
  add column if not exists xp integer not null default 0,
  add column if not exists streak_days integer not null default 0,
  add column if not exists last_active_date date;

-- 3. Task Subtasks (Checklist việc con)
create table if not exists public.task_subtasks (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  title text not null,
  done boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_task_subtasks_task on public.task_subtasks(task_id);

alter table public.task_subtasks enable row level security;

drop policy if exists "subtasks_member_all" on public.task_subtasks;
create policy "subtasks_member_all" on public.task_subtasks
  for all to authenticated
  using (
    exists (
      select 1 from public.tasks t
      where t.id = task_id and public.is_project_member(t.project_id)
    )
  )
  with check (
    exists (
      select 1 from public.tasks t
      where t.id = task_id and public.is_project_member(t.project_id)
    )
  );

-- 4. Project Resources (Thư viện link tài liệu chung)
create table if not exists public.project_resources (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  url text not null,
  category text not null default 'Tài liệu',
  added_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_project_resources_project on public.project_resources(project_id);

alter table public.project_resources enable row level security;

drop policy if exists "resources_member_select" on public.project_resources;
create policy "resources_member_select" on public.project_resources
  for select to authenticated
  using (public.is_project_member(project_id));

drop policy if exists "resources_member_insert" on public.project_resources;
create policy "resources_member_insert" on public.project_resources
  for insert to authenticated
  with check (added_by = auth.uid() and public.is_project_member(project_id));

drop policy if exists "resources_owner_or_manager_delete" on public.project_resources;
create policy "resources_owner_or_manager_delete" on public.project_resources
  for delete to authenticated
  using (added_by = auth.uid() or public.is_project_manager(project_id));

-- 5. Anonymous Peer Reviews (Chấm điểm chéo ẩn danh cuối kỳ)
create table if not exists public.peer_reviews (
  project_id uuid not null references public.projects(id) on delete cascade,
  reviewer_id uuid not null references auth.users(id) on delete cascade,
  reviewee_id uuid not null references auth.users(id) on delete cascade,
  score integer not null check (score >= 1 and score <= 5),
  comment text not null default '',
  updated_at timestamptz not null default now(),
  primary key (project_id, reviewer_id, reviewee_id),
  check (reviewer_id <> reviewee_id)
);

alter table public.peer_reviews enable row level security;

-- Reviewers can see/edit their own submitted ratings; anonymous aggregates are read via RPC below
drop policy if exists "peer_reviews_own_all" on public.peer_reviews;
create policy "peer_reviews_own_all" on public.peer_reviews
  for all to authenticated
  using (reviewer_id = auth.uid() and public.is_project_member(project_id))
  with check (reviewer_id = auth.uid() and public.is_project_member(project_id));

create or replace function public.get_project_peer_review_summary(p_project_id uuid)
returns table (
  reviewee_id uuid,
  avg_score numeric,
  review_count bigint
)
language sql
security definer
set search_path = public
stable
as $$
  select
    pr.reviewee_id,
    round(avg(pr.score)::numeric, 1) as avg_score,
    count(*) as review_count
  from public.peer_reviews pr
  where pr.project_id = p_project_id
    and public.is_project_member(p_project_id)
  group by pr.reviewee_id;
$$;

grant execute on function public.get_project_peer_review_summary(uuid) to authenticated;

-- 6. Allow managers (leader & co_leader) to update project announcement/notes/webhook
drop policy if exists "projects_update_owner" on public.projects;
drop policy if exists "projects_update_manager" on public.projects;
create policy "projects_update_manager" on public.projects
  for update to authenticated
  using (public.is_project_manager(id))
  with check (public.is_project_manager(id));
