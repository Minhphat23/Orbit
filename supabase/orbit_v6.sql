-- Orbit Messenger v4.0 — Presence (Online/Offline) & View-Once Photos Migration
-- Safe & idempotent. Run ONCE in Supabase SQL Editor.

-- 1. 2-state Presence on profiles (Online vs Hidden)
alter table public.profiles
  add column if not exists show_online boolean not null default true,
  add column if not exists last_seen_at timestamptz not null default now();

-- 2. View-Once Photos on messages
alter table public.messages
  add column if not exists view_once boolean not null default false,
  add column if not exists viewed_by jsonb not null default '[]'::jsonb;

-- RPC so any conversation member can mark a view-once photo as opened without needing UPDATE rights on sender's message
create or replace function public.mark_view_once_opened(p_message_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid text := auth.uid()::text;
  v_conv_id uuid;
  v_viewed jsonb;
begin
  if v_uid is null then
    raise exception 'Bạn cần đăng nhập.';
  end if;

  select conversation_id, coalesce(viewed_by, '[]'::jsonb)
  into v_conv_id, v_viewed
  from public.messages
  where id = p_message_id;

  if v_conv_id is null or not public.is_conversation_member(v_conv_id) then
    raise exception 'Không có quyền truy cập tin nhắn này.';
  end if;

  if not (v_viewed ? v_uid) then
    v_viewed := v_viewed || to_jsonb(v_uid);
    update public.messages
    set viewed_by = v_viewed
    where id = p_message_id;
  end if;

  return v_viewed;
end;
$$;

grant execute on function public.mark_view_once_opened(uuid) to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

notify pgrst, 'reload schema';
