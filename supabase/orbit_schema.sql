-- Orbit Messenger — Clean Idempotent Supabase Schema
-- Safe to run on existing Supabase (preserves existing profiles/chats/friends) or a brand new project.

-- 1. Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text,
  avatar_url text,
  updated_at timestamptz default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_auth" on public.profiles;
create policy "profiles_select_auth" on public.profiles
  for select to authenticated using (true);

drop policy if exists "profiles_upsert_own" on public.profiles;
create policy "profiles_upsert_own" on public.profiles
  for all to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- 2. Conversations & Members
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  is_group boolean not null default false,
  name text,
  avatar_url text,
  theme_bg text,
  streak_days integer not null default 0,
  last_streak_date date,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.conversations add column if not exists streak_days integer not null default 0;
alter table public.conversations add column if not exists last_streak_date date;

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member',
  last_read_at timestamptz not null default now(),
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

-- 3. Messages & Reactions
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  content text,
  image_url text,
  audio_url text,
  reply_to_id uuid references public.messages(id) on delete set null,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.messages add column if not exists audio_url text;

create index if not exists idx_messages_conv_created on public.messages(conversation_id, created_at desc);

create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null,
  created_at timestamptz not null default now(),
  unique (message_id, user_id, emoji)
);

-- 4. Friendships
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  addressee_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint friendships_no_self check (requester_id <> addressee_id),
  constraint friendships_unique_pair unique (requester_id, addressee_id)
);

-- 5. RPCs & Group Streak Trigger
create or replace function public.discover_users(search_query text default '')
returns table (
  user_id uuid,
  username text,
  avatar_url text,
  email text
)
language sql
security definer
set search_path = public, auth
as $$
  select
    u.id as user_id,
    coalesce(nullif(trim(p.username), ''), split_part(u.email, '@', 1)) as username,
    p.avatar_url,
    u.email::text as email
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id <> auth.uid()
    and (
      trim(coalesce(search_query, '')) = ''
      or coalesce(p.username, '') ilike '%' || trim(search_query) || '%'
      or u.email ilike '%' || trim(search_query) || '%'
    )
  order by u.created_at desc
  limit 40;
$$;

grant execute on function public.discover_users(text) to authenticated;

-- 6. Grants
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

notify pgrst, 'reload schema';
