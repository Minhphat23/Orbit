-- Kabanio v5.0 (Track B) — Task Emoji Reactions
-- Run this in Supabase SQL Editor AFTER v4_hotfix.sql.

create table if not exists public.task_reactions (
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('🔥', '👏', '❤️')),
  created_at timestamptz not null default now(),
  primary key (task_id, user_id, emoji)
);

create index if not exists idx_task_reactions_task on public.task_reactions(task_id);

alter table public.task_reactions enable row level security;

drop policy if exists "reactions_member_select" on public.task_reactions;
create policy "reactions_member_select" on public.task_reactions
  for select to authenticated
  using (
    exists (
      select 1 from public.tasks t
      where t.id = task_id and public.is_project_member(t.project_id)
    )
  );

drop policy if exists "reactions_member_insert" on public.task_reactions;
create policy "reactions_member_insert" on public.task_reactions
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.tasks t
      where t.id = task_id and public.is_project_member(t.project_id)
    )
  );

drop policy if exists "reactions_owner_delete" on public.task_reactions;
create policy "reactions_owner_delete" on public.task_reactions
  for delete to authenticated
  using (user_id = auth.uid());

grant select, insert, delete on public.task_reactions to authenticated;
