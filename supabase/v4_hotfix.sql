-- Kabanio — v4.1 Security & Bug Hotfix
-- Fixes:
--   1. Block self-voting in role_votes + only Leader can finalize vote / demote co_leader
--   2. Atomic send_project_kudos RPC: max 1 kudos per teammate/day + real +10 XP to receiver
--   3. Members can ONLY move/update tasks assigned to THEMSELVES (cannot drag others' tasks)
-- Run this in Supabase SQL Editor.

-- 1. No self-voting + Leader-only finalize & demote
delete from public.role_votes where voter_id = candidate_id;

alter table public.role_votes
  drop constraint if exists role_votes_no_self_vote;
alter table public.role_votes
  add constraint role_votes_no_self_vote check (voter_id <> candidate_id);

create or replace function public.apply_co_leader_vote(p_project_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_winner uuid;
begin
  if not public.is_project_leader(p_project_id) then
    raise exception 'Chỉ Trưởng nhóm mới có quyền chốt kết quả bỏ phiếu.';
  end if;

  select rv.candidate_id into v_winner
  from public.role_votes rv
  join public.project_members pm
    on pm.project_id = rv.project_id and pm.user_id = rv.candidate_id
  where rv.project_id = p_project_id
    and pm.role <> 'leader'
    and rv.voter_id <> rv.candidate_id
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

create or replace function public.demote_co_leader(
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
    raise exception 'Chỉ Trưởng nhóm mới có quyền hạ vai trò Phó nhóm.';
  end if;

  update public.project_members
  set role = 'member'
  where project_id = p_project_id
    and user_id = p_target_user_id
    and role = 'co_leader';
end;
$$;

grant execute on function public.demote_co_leader(uuid, uuid) to authenticated;

-- 2. Atomic Kudos RPC: max 1 kudos per sender -> receiver per project per day + real +10 XP
create or replace function public.send_project_kudos(
  p_project_id uuid,
  p_receiver_id uuid,
  p_badge text,
  p_message text
)
returns public.project_kudos
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sender uuid := auth.uid();
  v_already integer;
  v_created public.project_kudos;
begin
  if v_sender is null then
    raise exception 'Bạn cần đăng nhập để gửi lời khen.';
  end if;

  if v_sender = p_receiver_id then
    raise exception 'Bạn không thể tự gửi lời khen cho chính mình.';
  end if;

  if not public.is_project_member(p_project_id) then
    raise exception 'Bạn không phải thành viên của dự án này.';
  end if;

  select count(*) into v_already
  from public.project_kudos
  where project_id = p_project_id
    and sender_id = v_sender
    and receiver_id = p_receiver_id
    and created_at >= date_trunc('day', now());

  if v_already > 0 then
    raise exception 'Hôm nay bạn đã gửi lời khen cho thành viên này rồi (tối đa 1 lần/ngày).';
  end if;

  insert into public.project_kudos (project_id, sender_id, receiver_id, badge, message)
  values (p_project_id, v_sender, p_receiver_id, coalesce(nullif(trim(p_badge), ''), '🌟 Tuyệt vời'), coalesce(trim(p_message), ''))
  returning * into v_created;

  insert into public.profiles (user_id, xp, updated_at)
  values (p_receiver_id, 10, now())
  on conflict (user_id)
  do update set
    xp = coalesce(public.profiles.xp, 0) + 10,
    updated_at = now();

  return v_created;
end;
$$;

grant execute on function public.send_project_kudos(uuid, uuid, text, text) to authenticated;

-- 3. Members can ONLY update status/is_sos on tasks assigned to THEMSELVES
create or replace function public.enforce_member_task_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_project_manager(old.project_id) then
    if old.assignee_id is distinct from auth.uid() then
      raise exception 'Bạn chỉ có quyền cập nhật công việc được giao cho chính mình.';
    end if;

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
