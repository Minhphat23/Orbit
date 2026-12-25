-- Orbit Messenger v2.0 — All 15 Mobile-First Features Migration
-- 100% compatible with existing Orbit / Supabase tables (safe & idempotent).
-- Run this ONCE in Supabase SQL Editor.

-- 1. Seen receipts, Nicknames & Per-chat Mute on conversation_members
alter table public.conversation_members
  add column if not exists last_read_at timestamptz not null default now(),
  add column if not exists nickname text not null default '',
  add column if not exists is_muted boolean not null default false;

drop policy if exists "conv_members_update_self" on public.conversation_members;
create policy "conv_members_update_self" on public.conversation_members
  for update to authenticated
  using (public.is_conversation_member(conversation_id))
  with check (public.is_conversation_member(conversation_id));

-- 2. Pinned message on conversations
alter table public.conversations
  add column if not exists pinned_message_id uuid references public.messages(id) on delete set null;

-- 3. Edit, Unsend, Files, Multi-Photo Albums, Location & Reply on messages
alter table public.messages
  add column if not exists reply_to_id uuid references public.messages(id) on delete set null,
  add column if not exists edited_at timestamptz,
  add column if not exists is_unsent boolean not null default false,
  add column if not exists file_url text not null default '',
  add column if not exists file_name text not null default '',
  add column if not exists file_size integer not null default 0,
  add column if not exists attachments jsonb not null default '[]'::jsonb,
  add column if not exists location jsonb;

drop policy if exists "messages_sender_update" on public.messages;
create policy "messages_sender_update" on public.messages
  for update to authenticated
  using (sender_id = auth.uid())
  with check (sender_id = auth.uid());

-- Update preview trigger to handle files, albums, locations & voice cleanly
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
      when new.is_unsent then 'Tin nhắn đã được thu hồi'
      when length(trim(coalesce(new.audio_url, ''))) > 0 then '🎤 Tin nhắn thoại'
      when length(trim(coalesce(new.file_url, ''))) > 0 then '📎 ' || coalesce(nullif(new.file_name, ''), 'Tệp đính kèm')
      when new.location is not null then '📍 Đã chia sẻ vị trí'
      when jsonb_array_length(coalesce(new.attachments, '[]'::jsonb)) > 1 then '🖼️ Đã gửi ' || jsonb_array_length(new.attachments)::text || ' ảnh'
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

-- 4. Message Reactions (ensured)
create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null,
  created_at timestamptz not null default now(),
  unique (message_id, user_id, emoji)
);

alter table public.message_reactions enable row level security;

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

-- 5. Group Polls & Votes
create table if not exists public.chat_polls (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  question text not null,
  options jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_polls_conv on public.chat_polls(conversation_id, created_at desc);

create table if not exists public.chat_poll_votes (
  poll_id uuid not null references public.chat_polls(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  option_index integer not null,
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);

alter table public.chat_polls enable row level security;
alter table public.chat_poll_votes enable row level security;

drop policy if exists "polls_member_select" on public.chat_polls;
create policy "polls_member_select" on public.chat_polls
  for select to authenticated
  using (public.is_conversation_member(conversation_id));

drop policy if exists "polls_member_insert" on public.chat_polls;
create policy "polls_member_insert" on public.chat_polls
  for insert to authenticated
  with check (created_by = auth.uid() and public.is_conversation_member(conversation_id));

drop policy if exists "polls_creator_delete" on public.chat_polls;
create policy "polls_creator_delete" on public.chat_polls
  for delete to authenticated
  using (created_by = auth.uid());

drop policy if exists "poll_votes_select" on public.chat_poll_votes;
create policy "poll_votes_select" on public.chat_poll_votes
  for select to authenticated
  using (
    exists (
      select 1 from public.chat_polls p
      where p.id = poll_id and public.is_conversation_member(p.conversation_id)
    )
  );

drop policy if exists "poll_votes_upsert_own" on public.chat_poll_votes;
create policy "poll_votes_upsert_own" on public.chat_poll_votes
  for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.chat_polls p
      where p.id = poll_id and public.is_conversation_member(p.conversation_id)
    )
  );

-- 6. 24h Orbit Notes (Messenger/Instagram style status notes)
create table if not exists public.user_notes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  content text not null default '',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);

alter table public.user_notes enable row level security;

drop policy if exists "notes_select_auth" on public.user_notes;
create policy "notes_select_auth" on public.user_notes
  for select to authenticated
  using (expires_at > now());

drop policy if exists "notes_upsert_own" on public.user_notes;
create policy "notes_upsert_own" on public.user_notes
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- 7. Expand `media` bucket to 10MB + documents (PDF, Word, ZIP, TXT)
update storage.buckets
set
  file_size_limit = 10485760,
  allowed_mime_types = array[
    'image/png', 'image/jpeg', 'image/webp', 'image/gif',
    'audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/wav',
    'application/pdf', 'application/zip', 'application/x-zip-compressed',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain'
  ]
where id = 'media';

-- 8. Realtime Publication
do $$
declare
  t text;
begin
  foreach t in array array['messages', 'conversations', 'conversation_members', 'message_reactions', 'chat_polls', 'chat_poll_votes', 'user_notes'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- 9. Grants & Reload PostgREST Schema Cache
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

notify pgrst, 'reload schema';
