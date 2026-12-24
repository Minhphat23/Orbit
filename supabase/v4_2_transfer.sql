-- Kabanio v4.2 — Transfer Project Leadership RPC
-- Allows the current Leader to transfer leadership to another member before leaving.
-- Run this in Supabase SQL Editor.

create or replace function public.transfer_project_leadership(
  p_project_id uuid,
  p_new_leader_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := auth.uid();
begin
  if v_caller is null or not public.is_project_leader(p_project_id) then
    raise exception 'Chỉ Trưởng nhóm hiện tại mới có quyền chuyển nhượng quyền Trưởng nhóm.';
  end if;

  if p_new_leader_id = v_caller then
    raise exception 'Bạn đã là Trưởng nhóm rồi.';
  end if;

  if not exists (
    select 1 from public.project_members
    where project_id = p_project_id and user_id = p_new_leader_id
  ) then
    raise exception 'Người nhận quyền phải là thành viên trong dự án.';
  end if;

  update public.projects
  set owner_id = p_new_leader_id
  where id = p_project_id;

  update public.project_members
  set role = 'co_leader'
  where project_id = p_project_id and user_id = v_caller;

  update public.project_members
  set role = 'leader'
  where project_id = p_project_id and user_id = p_new_leader_id;
end;
$$;

grant execute on function public.transfer_project_leadership(uuid, uuid) to authenticated;
