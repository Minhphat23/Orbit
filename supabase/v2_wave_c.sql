-- StudyFlow AI — v2 Wave C Migration
-- Adds project activity_logs (notification feed).
-- Run this in Supabase SQL Editor AFTER v2_wave_b.sql, and enable Realtime on `activity_logs` if desired.

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  actor_name text not null default '',
  action text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_activity_logs_project_time
  on public.activity_logs(project_id, created_at desc);

alter table public.activity_logs enable row level security;

drop policy if exists "activity_member_select" on public.activity_logs;
create policy "activity_member_select" on public.activity_logs
  for select to authenticated
  using (public.is_project_member(project_id));

drop policy if exists "activity_member_insert" on public.activity_logs;
create policy "activity_member_insert" on public.activity_logs
  for insert to authenticated
  with check (
    actor_id = auth.uid()
    and public.is_project_member(project_id)
  );
