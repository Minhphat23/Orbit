-- Hardened Row Level Security for StudyFlow AI (Wave 3 C2)
-- Run this in Supabase SQL Editor AFTER running supabase/schema.sql.

-- 1. Drop temporary dev policies created in schema.sql
drop policy if exists "auth_all_projects" on public.projects;
drop policy if exists "auth_all_members" on public.project_members;
drop policy if exists "auth_all_tasks" on public.tasks;
drop policy if exists "auth_all_comments" on public.task_comments;

-- 2. Helper to check membership without recursive RLS loops
create or replace function public.is_project_member(p_project_id uuid)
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
  );
$$;

-- 3. Secure RPC for joining a project by exact invite_code (without exposing all projects)
create or replace function public.join_project_by_code(p_invite_code text)
returns public.projects
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text := coalesce(auth.jwt() ->> 'email', '');
  v_project public.projects;
begin
  if v_user_id is null then
    raise exception 'Bạn cần đăng nhập để tham gia dự án.';
  end if;

  select * into v_project
  from public.projects
  where invite_code = upper(trim(p_invite_code))
  limit 1;

  if v_project.id is null then
    raise exception 'Không tìm thấy dự án với mã mời này.';
  end if;

  insert into public.project_members (project_id, user_id, user_email, role)
  values (v_project.id, v_user_id, v_email, 'member')
  on conflict (project_id, user_id) do nothing;

  return v_project;
end;
$$;

grant execute on function public.join_project_by_code(text) to authenticated;

-- 4. Member-scoped RLS policies
-- PROJECTS
create policy "projects_select_member_or_owner" on public.projects
  for select to authenticated
  using (owner_id = auth.uid() or public.is_project_member(id));

create policy "projects_insert_owner" on public.projects
  for insert to authenticated
  with check (owner_id = auth.uid());

create policy "projects_update_owner" on public.projects
  for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

create policy "projects_delete_owner" on public.projects
  for delete to authenticated
  using (owner_id = auth.uid());

-- PROJECT MEMBERS
create policy "members_select_same_project" on public.project_members
  for select to authenticated
  using (public.is_project_member(project_id));

create policy "members_insert_self_for_owned_project" on public.project_members
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.owner_id = auth.uid()
    )
  );

create policy "members_delete_self_or_owner" on public.project_members
  for delete to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.projects p
      where p.id = project_id and p.owner_id = auth.uid()
    )
  );

-- TASKS
create policy "tasks_member_all" on public.tasks
  for all to authenticated
  using (public.is_project_member(project_id))
  with check (public.is_project_member(project_id));

-- TASK COMMENTS
create policy "comments_member_select" on public.task_comments
  for select to authenticated
  using (
    exists (
      select 1 from public.tasks t
      where t.id = task_id and public.is_project_member(t.project_id)
    )
  );

create policy "comments_member_insert" on public.task_comments
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.tasks t
      where t.id = task_id and public.is_project_member(t.project_id)
    )
  );

create policy "comments_author_delete" on public.task_comments
  for delete to authenticated
  using (user_id = auth.uid());
