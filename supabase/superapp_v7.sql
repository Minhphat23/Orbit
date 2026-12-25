-- Kabanio SuperApp v7.0 Migration
-- Adds:
--   1. Voice Messages (`messages.audio_url`) + audio MIME types on `media` bucket
--   2. Group Chat Streak (`conversations.streak_days`, `last_streak_date`) auto-updated on message insert
--   3. Friendships (`friendships` table + Messenger-style friend search, request, accept, invite to group)
-- Run this ONCE in Supabase SQL Editor.

-- 1. Voice message column on messages
alter table public.messages
  add column if not exists audio_url text not null default '';

-- Allow audio uploads in `media` bucket (up to 5MB)
update storage.buckets
set
  file_size_limit = 5242880,
  allowed_mime_types = array[
    'image/png', 'image/jpeg', 'image/webp', 'image/gif',
    'audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/wav'
  ]
where id = 'media';

-- 2. Group / Conversation Streak
alter table public.conversations
  add column if not exists streak_days integer not null default 0,
  add column if not exists last_streak_date date;

create or replace function public.update_conversation_preview()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (new.created_at at time zone 'Asia/Ho_Chi_Minh')::date;
  v_yesterday date := v_today - 1;
begin
  update public.conversations
  set
    last_message_text = case
      when length(trim(coalesce(new.audio_url, ''))) > 0 then '🎤 Tin nhắn thoại'
      when length(trim(coalesce(new.content, ''))) > 0 then left(trim(new.content), 90)
      when length(trim(coalesce(new.image_url, ''))) > 0 then '📷 Đã gửi một ảnh'
      else 'Tin nhắn mới'
    end,
    last_message_at = new.created_at,
    streak_days = case
      when last_streak_date = v_today then greatest(streak_days, 1)
      when last_streak_date = v_yesterday then streak_days + 1
      else 1
    end,
    last_streak_date = v_today
  where id = new.conversation_id;
  return new;
end;
$$;

-- 3. Friendships (Messenger-style Add Friend & Invite to Group)
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  addressee_id uuid not null references auth.users(id) on delete cascade,
  status text not null check (status in ('pending', 'accepted')) default 'pending',
  created_at timestamptz not null default now(),
  check (requester_id <> addressee_id)
);

create unique index if not exists idx_friendships_pair
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

alter table public.friendships enable row level security;

drop policy if exists "friendships_own_select" on public.friendships;
create policy "friendships_own_select" on public.friendships
  for select to authenticated
  using (requester_id = auth.uid() or addressee_id = auth.uid());

drop policy if exists "friendships_requester_insert" on public.friendships;
create policy "friendships_requester_insert" on public.friendships
  for insert to authenticated
  with check (requester_id = auth.uid());

drop policy if exists "friendships_addressee_update" on public.friendships;
create policy "friendships_addressee_update" on public.friendships
  for update to authenticated
  using (addressee_id = auth.uid())
  with check (addressee_id = auth.uid());

drop policy if exists "friendships_own_delete" on public.friendships;
create policy "friendships_own_delete" on public.friendships
  for delete to authenticated
  using (requester_id = auth.uid() or addressee_id = auth.uid());

-- Discover users to add as friends (returns safe public fields only)
create or replace function public.discover_users(p_query text default '')
returns table (
  user_id uuid,
  email text,
  username text,
  avatar_url text
)
language sql
security definer
set search_path = public
stable
as $$
  select
    u.id as user_id,
    u.email::text as email,
    coalesce(nullif(trim(p.username), ''), split_part(u.email, '@', 1)) as username,
    coalesce(p.avatar_url, '') as avatar_url
  from auth.users u
  left join public.profiles p on p.user_id = u.id
  where u.id <> auth.uid()
    and (
      trim(coalesce(p_query, '')) = ''
      or lower(coalesce(p.username, '')) like '%' || lower(trim(p_query)) || '%'
      or lower(coalesce(u.email, '')) like '%' || lower(trim(p_query)) || '%'
    )
  order by u.created_at desc
  limit 30;
$$;

grant execute on function public.discover_users(text) to authenticated;

-- Invite a friend directly into a group conversation (no invite code needed!)
create or replace function public.invite_user_to_conversation(
  p_conv_id uuid,
  p_target_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
begin
  if not public.is_conversation_member(p_conv_id) then
    raise exception 'Bạn không phải thành viên của nhóm chat này.';
  end if;

  select email into v_email from auth.users where id = p_target_user_id limit 1;
  if v_email is null then
    raise exception 'Không tìm thấy người dùng này.';
  end if;

  insert into public.conversation_members (conversation_id, user_id, user_email, role)
  values (p_conv_id, p_target_user_id, v_email, 'member')
  on conflict (conversation_id, user_id) do nothing;
end;
$$;

grant execute on function public.invite_user_to_conversation(uuid, uuid) to authenticated;

-- Start direct chat by target user_id (1-click from Friends list)
create or replace function public.start_direct_chat_by_id(p_target_user_id uuid)
returns public.conversations
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target_email text;
begin
  select email into v_target_email from auth.users where id = p_target_user_id limit 1;
  if v_target_email is null then
    raise exception 'Không tìm thấy người dùng.';
  end if;
  return public.start_direct_chat(v_target_email);
end;
$$;

grant execute on function public.start_direct_chat_by_id(uuid) to authenticated;

-- Ensure table-level GRANTs
grant select, insert, update, delete on all tables in schema public to authenticated;
