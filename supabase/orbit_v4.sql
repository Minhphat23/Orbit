-- Orbit Messenger v3.0 — 15 Zalo / Messenger / Signal / Zulip Features Migration
-- Safe & idempotent. Run ONCE in Supabase SQL Editor.

-- 1. Archive, Hide, Manual Unread & Pin on conversation_members
alter table public.conversation_members
  add column if not exists is_pinned boolean not null default false,
  add column if not exists is_archived boolean not null default false,
  add column if not exists is_hidden boolean not null default false,
  add column if not exists manual_unread boolean not null default false;

-- 2. Blocked Users
create table if not exists public.blocked_users (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

alter table public.blocked_users enable row level security;

drop policy if exists "blocked_own_all" on public.blocked_users;
create policy "blocked_own_all" on public.blocked_users
  for all to authenticated
  using (blocker_id = auth.uid())
  with check (blocker_id = auth.uid());

-- 3. Chat Reminders (Zalo-style group/DM reminders)
create table if not exists public.chat_reminders (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  title text not null,
  remind_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_reminders_conv
  on public.chat_reminders(conversation_id, remind_at asc);

alter table public.chat_reminders enable row level security;

drop policy if exists "reminders_member_select" on public.chat_reminders;
create policy "reminders_member_select" on public.chat_reminders
  for select to authenticated
  using (public.is_conversation_member(conversation_id));

drop policy if exists "reminders_member_insert" on public.chat_reminders;
create policy "reminders_member_insert" on public.chat_reminders
  for insert to authenticated
  with check (created_by = auth.uid() and public.is_conversation_member(conversation_id));

drop policy if exists "reminders_member_delete" on public.chat_reminders;
create policy "reminders_member_delete" on public.chat_reminders
  for delete to authenticated
  using (public.is_conversation_member(conversation_id));

-- 4. Scheduled Messages (Zulip / Telegram style)
create table if not exists public.scheduled_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  sender_name text not null default '',
  content text not null,
  send_at timestamptz not null,
  sent boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_scheduled_messages_due
  on public.scheduled_messages(sender_id, sent, send_at asc);

alter table public.scheduled_messages enable row level security;

drop policy if exists "sched_own_all" on public.scheduled_messages;
create policy "sched_own_all" on public.scheduled_messages
  for all to authenticated
  using (sender_id = auth.uid())
  with check (sender_id = auth.uid() and public.is_conversation_member(conversation_id));

-- 5. Push Tokens (Ready for Firebase Cloud Messaging FCM Android/iOS Push)
create table if not exists public.push_tokens (
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null,
  platform text not null default 'web',
  updated_at timestamptz not null default now(),
  primary key (user_id, token)
);

alter table public.push_tokens enable row level security;

drop policy if exists "push_tokens_own" on public.push_tokens;
create policy "push_tokens_own" on public.push_tokens
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- 6. RPC: "Cloud của tôi" (Private self-chat synced across devices)
create or replace function public.get_or_create_my_cloud()
returns public.conversations
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := coalesce(auth.jwt() ->> 'email', '');
  v_existing public.conversations;
  v_created public.conversations;
begin
  if v_uid is null then
    raise exception 'Bạn cần đăng nhập để mở Cloud của tôi.';
  end if;

  select c.* into v_existing
  from public.conversations c
  join public.conversation_members m on m.conversation_id = c.id and m.user_id = v_uid
  where c.is_group = false
    and c.name = 'Cloud của tôi'
    and (select count(*) from public.conversation_members m2 where m2.conversation_id = c.id) = 1
  limit 1;

  if v_existing.id is not null then
    return v_existing;
  end if;

  insert into public.conversations (name, is_group, avatar_url, wallpaper, created_by)
  values ('Cloud của tôi', false, '', 'delft-mist', v_uid)
  returning * into v_created;

  insert into public.conversation_members (conversation_id, user_id, user_email, role, is_pinned)
  values (v_created.id, v_uid, v_email, 'admin', true);

  return v_created;
end;
$$;

grant execute on function public.get_or_create_my_cloud() to authenticated;

-- 7. Realtime Publication + Grants
do $$
declare
  t text;
begin
  foreach t in array array['chat_reminders', 'scheduled_messages', 'blocked_users'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

notify pgrst, 'reload schema';
