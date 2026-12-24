-- StudyFlow AI — v2 Wave B Migration
-- Adds co_leader role + voting, strict member-only task status enforcement, and task_attachments + Storage bucket.
-- Run this in Supabase SQL Editor AFTER schema.sql, rls.sql, and v2_wave_a.sql.

-- 1. Allow 'co_leader' role in project_members
alter table public.project_members
  drop constraint if exists project_members_role_check;

alter table public.project_members
  add constraint project_members_role_check
  check (role in ('leader', 'co_leader', 'member'));

-- 2. Role helpers (SECURITY DEFINER to avoid recursive RLS)
create or replace function public.is_project_manager(p_project_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.project_members
    where project_id = p_project_id
      and user_id = auth.uid()
      and role in ('leader', 'co_leader')
  );
$$;

create or replace function public.is_project_leader(p_project_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.project_members
    where project_id = p_project_id
      and user_id = auth.uid()
      and role = 'leader'
  );
$$;

-- 3. Strict task permissions:
--    - leader / co_leader: full CRUD on tasks
--    - member: SELECT + UPDATE status ONLY (cannot alter title, description, priority, assignee_id, due_date)
drop policy if exists "tasks_member_all" on public.tasks;
drop policy if exists "tasks_member_select" on public.tasks;
drop policy if exists "tasks_manager_insert" on public.tasks;
drop policy if exists "tasks_member_update" on public.tasks;
drop policy if exists "tasks_manager_delete" on public.tasks;

create policy "tasks_member_select" on public.tasks
  for select to authenticated
  using (public.is_project_member(project_id));

create policy "tasks_manager_insert" on public.tasks
  for insert to authenticated
  with check (public.is_project_manager(project_id));

create policy "tasks_member_update" on public.tasks
  for update to authenticated
  using (public.is_project_member(project_id))
  with check (public.is_project_member(project_id));

create policy "tasks_manager_delete" on public.tasks
  for delete to authenticated
  using (public.is_project_manager(project_id));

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
       or new.project_id is distinct from old.project_id then
      raise exception 'Thành viên chỉ có quyền cập nhật trạng thái hoàn thành của công việc.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_member_task_update on public.tasks;
create trigger trg_enforce_member_task_update
  before update on public.tasks
  for each row
  execute function public.enforce_member_task_update();

-- 4. Co-leader voting table + RPCs (leader direct appoint OR group vote)
create table if not exists public.role_votes (
  project_id uuid not null references public.projects(id) on delete cascade,
  voter_id uuid not null references auth.users(id) on delete cascade,
  candidate_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (project_id, voter_id)
);

alter table public.role_votes enable row level security;

drop policy if exists "votes_member_select" on public.role_votes;
create policy "votes_member_select" on public.role_votes
  for select to authenticated
  using (public.is_project_member(project_id));

drop policy if exists "votes_member_upsert" on public.role_votes;
create policy "votes_member_upsert" on public.role_votes
  for insert to authenticated
  with check (
    voter_id = auth.uid()
    and public.is_project_member(project_id)
  );

drop policy if exists "votes_member_update" on public.role_votes;
create policy "votes_member_update" on public.role_votes
  for update to authenticated
  using (voter_id = auth.uid() and public.is_project_member(project_id))
  with check (voter_id = auth.uid() and public.is_project_member(project_id));

create or replace function public.appoint_co_leader(
  p_project_id uuid,
  p_target_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_project_leader(p_project_id) then
    raise exception 'Chỉ trưởng nhóm mới có quyền chỉ định phó nhóm.';
  end if;

  update public.project_members
  set role = 'member'
  where project_id = p_project_id and role = 'co_leader';

  update public.project_members
  set role = 'co_leader'
  where project_id = p_project_id
    and user_id = p_target_user_id
    and role <> 'leader';
end;
$$;

grant execute on function public.appoint_co_leader(uuid, uuid) to authenticated;

create or replace function public.apply_co_leader_vote(p_project_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_winner uuid;
begin
  if not public.is_project_member(p_project_id) then
    raise exception 'Bạn không phải thành viên của dự án này.';
  end if;

  select rv.candidate_id into v_winner
  from public.role_votes rv
  join public.project_members pm
    on pm.project_id = rv.project_id and pm.user_id = rv.candidate_id
  where rv.project_id = p_project_id
    and pm.role <> 'leader'
  group by rv.candidate_id
  order by count(*) desc, min(rv.created_at) asc
  limit 1;

  if v_winner is null then
    raise exception 'Chưa có phiếu bầu hợp lệ nào cho thành viên.';
  end if;

  update public.project_members
  set role = 'member'
  where project_id = p_project_id and role = 'co_leader';

  update public.project_members
  set role = 'co_leader'
  where project_id = p_project_id and user_id = v_winner;

  return v_winner;
end;
$$;

grant execute on function public.apply_co_leader_vote(uuid) to authenticated;

-- 5. Task attachments (files & images submitted by members, max 10MB)
create table if not exists public.task_attachments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  uploader_id uuid not null references auth.users(id) on delete cascade,
  file_name text not null,
  file_path text not null,
  file_size bigint not null default 0,
  mime_type text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_task_attachments_task on public.task_attachments(task_id);

alter table public.task_attachments enable row level security;

drop policy if exists "attachments_member_select" on public.task_attachments;
create policy "attachments_member_select" on public.task_attachments
  for select to authenticated
  using (
    exists (
      select 1 from public.tasks t
      where t.id = task_id and public.is_project_member(t.project_id)
    )
  );

drop policy if exists "attachments_member_insert" on public.task_attachments;
create policy "attachments_member_insert" on public.task_attachments
  for insert to authenticated
  with check (
    uploader_id = auth.uid()
    and exists (
      select 1 from public.tasks t
      where t.id = task_id and public.is_project_member(t.project_id)
    )
  );

drop policy if exists "attachments_owner_or_manager_update" on public.task_attachments;
create policy "attachments_owner_or_manager_update" on public.task_attachments
  for update to authenticated
  using (
    uploader_id = auth.uid()
    or exists (
      select 1 from public.tasks t
      where t.id = task_id and public.is_project_manager(t.project_id)
    )
  );

drop policy if exists "attachments_owner_or_manager_delete" on public.task_attachments;
create policy "attachments_owner_or_manager_delete" on public.task_attachments
  for delete to authenticated
  using (
    uploader_id = auth.uid()
    or exists (
      select 1 from public.tasks t
      where t.id = task_id and public.is_project_manager(t.project_id)
    )
  );

-- Storage bucket for submitted files & images (max 10MB)
insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', true, 10485760)
on conflict (id) do nothing;

drop policy if exists "storage_attachments_read" on storage.objects;
create policy "storage_attachments_read" on storage.objects
  for select to public
  using (bucket_id = 'attachments');

drop policy if exists "storage_attachments_insert" on storage.objects;
create policy "storage_attachments_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'attachments');

drop policy if exists "storage_attachments_delete" on storage.objects;
create policy "storage_attachments_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'attachments');
