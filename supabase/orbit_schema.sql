-- Orbit Messenger — Full Compatible & Idempotent Supabase Schema
-- 100% aligned with existing tables (profiles.user_id, conversations.wallpaper, messages.vanish_at, RPCs).
-- Optional upgrade: adds `messages.reply_to_id` + `message_reactions` table for replies & emoji reactions.
-- Safe to run on your existing Supabase OR on a brand new Supabase project.

-- 1. Profiles (primary key: user_id)
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null default '',
  avatar_url text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_authenticated" on public.profiles;
create policy "profiles_select_authenticated" on public.profiles
  for select to authenticated using (true);

drop policy if exists "profiles_upsert_own" on public.profiles;
create policy "profiles_upsert_own" on public.profiles
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 2. Conversations & Members
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  name text not null default '',
  is_group boolean not null default false,
  avatar_url text not null default '',
  wallpaper text not null default 'default',
  invite_code text unique,
  created_by uuid not null references auth.users(id) on delete cascade,
  last_message_text text not null default '',
  last_message_at timestamptz not null default now(),
  streak_days integer not null default 0,
  last_streak_date date,
  created_at timestamptz not null default now()
);

alter table public.conversations
  add column if not exists streak_days integer not null default 0,
  add column if not exists last_streak_date date;

create index if not exists idx_conversations_last_msg
  on public.conversations(last_message_at desc);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  user_email text not null default '',
  role text not null check (role in ('admin', 'member')) default 'member',
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create index if not exists idx_conv_members_user
  on public.conversation_members(user_id);

-- 3. Messages & Reactions (adds reply_to_id + message_reactions cleanly)
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  sender_name text not null default '',
  content text not null default '',
  image_url text not null default '',
  audio_url text not null default '',
  vanish_at timestamptz,
  reply_to_id uuid references public.messages(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.messages
  add column if not exists audio_url text not null default '',
  add column if not exists reply_to_id uuid references public.messages(id) on delete set null;

create index if not exists idx_messages_conv_time
  on public.messages(conversation_id, created_at desc);

create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null,
  created_at timestamptz not null default now(),
  unique (message_id, user_id, emoji)
);

create index if not exists idx_message_reactions_msg
  on public.message_reactions(message_id);

-- 4. Friendships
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

-- 5. Membership Helper & Triggers
create or replace function public.is_conversation_member(p_conv_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.conversation_members
    where conversation_id = p_conv_id and user_id = auth.uid()
  );
$$;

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

drop trigger if exists trg_update_conversation_preview on public.messages;
create trigger trg_update_conversation_preview
  after insert on public.messages
  for each row execute function public.update_conversation_preview();

-- 6. RPCs (matching Orbit frontend)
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
  limit 40;
$$;

create or replace function public.start_direct_chat(p_target_email text)
returns public.conversations
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_my_email text := coalesce(auth.jwt() ->> 'email', '');
  v_target_id uuid;
  v_target_email text;
  v_existing public.conversations;
  v_created public.conversations;
begin
  if v_uid is null then
    raise exception 'Bạn cần đăng nhập để bắt đầu trò chuyện.';
  end if;

  select id, email into v_target_id, v_target_email
  from auth.users
  where lower(email) = lower(trim(p_target_email))
  limit 1;

  if v_target_id is null then
    raise exception 'Không tìm thấy tài khoản Orbit với email này.';
  end if;

  if v_target_id = v_uid then
    raise exception 'Không thể tạo cuộc trò chuyện 1-1 với chính mình.';
  end if;

  select c.* into v_existing
  from public.conversations c
  join public.conversation_members m1 on m1.conversation_id = c.id and m1.user_id = v_uid
  join public.conversation_members m2 on m2.conversation_id = c.id and m2.user_id = v_target_id
  where c.is_group = false
  limit 1;

  if v_existing.id is not null then
    return v_existing;
  end if;

  insert into public.conversations (name, is_group, created_by)
  values ('', false, v_uid)
  returning * into v_created;

  insert into public.conversation_members (conversation_id, user_id, user_email, role)
  values
    (v_created.id, v_uid, v_my_email, 'admin'),
    (v_created.id, v_target_id, v_target_email, 'member');

  return v_created;
end;
$$;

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

grant execute on function public.discover_users(text) to authenticated;
grant execute on function public.start_direct_chat(text) to authenticated;
grant execute on function public.start_direct_chat_by_id(uuid) to authenticated;
grant execute on function public.invite_user_to_conversation(uuid, uuid) to authenticated;

-- 7. Row Level Security for message_reactions & core tables
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_reactions enable row level security;
alter table public.friendships enable row level security;

drop policy if exists "msg_react_select" on public.message_reactions;
create policy "msg_react_select" on public.message_reactions
  for select to authenticated
  using (
    exists (
      select 1 from public.messages m
      where m.id = message_id and public.is_conversation_member(m.conversation_id)
    )
  );

drop policy if exists "msg_react_insert" on public.message_reactions;
create policy "msg_react_insert" on public.message_reactions
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.messages m
      where m.id = message_id and public.is_conversation_member(m.conversation_id)
    )
  );

drop policy if exists "msg_react_delete" on public.message_reactions;
create policy "msg_react_delete" on public.message_reactions
  for delete to authenticated
  using (user_id = auth.uid());

-- 8. Storage bucket `media` (images + voice audio up to 5MB)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'media',
  'media',
  true,
  5242880,
  array[
    'image/png', 'image/jpeg', 'image/webp', 'image/gif',
    'audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/wav'
  ]
)
on conflict (id) do update set
  file_size_limit = 5242880,
  allowed_mime_types = array[
    'image/png', 'image/jpeg', 'image/webp', 'image/gif',
    'audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/wav'
  ];

-- 9. Enable Realtime Publication for instant messages & reactions
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversations'
  ) then
    alter publication supabase_realtime add table public.conversations;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_reactions'
  ) then
    alter publication supabase_realtime add table public.message_reactions;
  end if;
end $$;

-- 10. Grants & Reload PostgREST schema cache
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

notify pgrst, 'reload schema';
