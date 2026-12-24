-- Kabanio — v4 Complete Migration (All 15 v4 Features in ONE file)
-- Run this in Supabase SQL Editor AFTER v3_all.sql.

-- 1. Tasks: SOS Blocker Flag & Task Dependency (Blocked By)
alter table public.tasks
  add column if not exists is_sos boolean not null default false,
  add column if not exists blocked_by uuid references public.tasks(id) on delete set null;

-- 2. Profiles: Daily Mood Check-in & Live Study Together Focus status
alter table public.profiles
  add column if not exists daily_mood text not null default '',
  add column if not exists daily_mood_date date,
  add column if not exists focus_until timestamptz;

-- 3. Group Availability Grid (When2Meet mini: 7 days x 3 sessions)
create table if not exists public.availability_slots (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  slots jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

alter table public.availability_slots enable row level security;

drop policy if exists "avail_member_select" on public.availability_slots;
create policy "avail_member_select" on public.availability_slots
  for select to authenticated
  using (public.is_project_member(project_id));

drop policy if exists "avail_member_upsert" on public.availability_slots;
create policy "avail_member_upsert" on public.availability_slots
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_project_member(project_id));

drop policy if exists "avail_member_update" on public.availability_slots;
create policy "avail_member_update" on public.availability_slots
  for update to authenticated
  using (user_id = auth.uid() and public.is_project_member(project_id))
  with check (user_id = auth.uid() and public.is_project_member(project_id));

-- 4. Group Expense Splitter (Quỹ nhóm & Chia tiền)
create table if not exists public.project_expenses (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  payer_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  amount integer not null check (amount > 0),
  paid_by_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_project_expenses_project on public.project_expenses(project_id);

alter table public.project_expenses enable row level security;

drop policy if exists "expenses_member_all" on public.project_expenses;
create policy "expenses_member_all" on public.project_expenses
  for all to authenticated
  using (public.is_project_member(project_id))
  with check (public.is_project_member(project_id));

-- 5. Team Kudos (Khen ngợi đồng đội +10 XP)
create table if not exists public.project_kudos (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  receiver_id uuid not null references auth.users(id) on delete cascade,
  badge text not null default '🌟 Tuyệt vời',
  message text not null default '',
  created_at timestamptz not null default now(),
  check (sender_id <> receiver_id)
);

create index if not exists idx_project_kudos_project on public.project_kudos(project_id, created_at desc);

alter table public.project_kudos enable row level security;

drop policy if exists "kudos_member_select" on public.project_kudos;
create policy "kudos_member_select" on public.project_kudos
  for select to authenticated
  using (public.is_project_member(project_id));

drop policy if exists "kudos_member_insert" on public.project_kudos;
create policy "kudos_member_insert" on public.project_kudos
  for insert to authenticated
  with check (sender_id = auth.uid() and public.is_project_member(project_id));

-- 6. Anonymous Midterm Feedback Box (Hộp góp ý ẩn danh giữa kỳ)
create table if not exists public.midterm_feedback (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  category text not null default 'Tiến độ',
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_midterm_feedback_project on public.midterm_feedback(project_id, created_at desc);

alter table public.midterm_feedback enable row level security;

drop policy if exists "feedback_author_insert" on public.midterm_feedback;
create policy "feedback_author_insert" on public.midterm_feedback
  for insert to authenticated
  with check (author_id = auth.uid() and public.is_project_member(project_id));

drop policy if exists "feedback_author_select_own" on public.midterm_feedback;
create policy "feedback_author_select_own" on public.midterm_feedback
  for select to authenticated
  using (author_id = auth.uid());

-- Anonymous reader RPC so members see feedback WITHOUT author_id
create or replace function public.list_anonymous_feedback(p_project_id uuid)
returns table (
  id uuid,
  category text,
  content text,
  created_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select f.id, f.category, f.content, f.created_at
  from public.midterm_feedback f
  where f.project_id = p_project_id
    and public.is_project_member(p_project_id)
  order by f.created_at desc
  limit 50;
$$;

grant execute on function public.list_anonymous_feedback(uuid) to authenticated;

-- 7. Update member task trigger to allow members to toggle `is_sos` along with `status`
create or replace function public.enforce_member_task_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_project_manager(old.project_id) then
    if new.title is distinct from old.title
       or new.description is distinct from old.description
       or new.priority is distinct from old.priority
       or new.assignee_id is distinct from old.assignee_id
       or new.due_date is distinct from old.due_date
       or new.blocked_by is distinct from old.blocked_by
       or new.project_id is distinct from old.project_id then
      raise exception 'Thành viên chỉ có quyền cập nhật trạng thái hoàn thành hoặc bật cờ SOS của công việc.';
    end if;
  end if;
  return new;
end;
$$;

-- 8. Ensure PostgreSQL table-level GRANTs for authenticated role
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
