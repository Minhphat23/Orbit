-- Kabanio SuperApp — Wave S1 & S2 Database Schema (Optimized for 100-1,000 users on Free Tier)
-- Includes Messenger Chat (1-1 & Group), Linked Kabanio Projects, Locket Posts & Media Bucket.
-- Run this ONCE in Supabase SQL Editor.

-- 1. Conversations (1-1 DM & Group Chats)
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  name text not null default '',
  is_group boolean not null default false,
  avatar_url text not null default '',
  wallpaper text not null default 'default',
  invite_code text unique,
  linked_project_id uuid references public.projects(id) on delete set null,
  created_by uuid not null references auth.users(id) on delete cascade,
  last_message_text text not null default '',
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_conversations_last_msg
  on public.conversations(last_message_at desc);

-- 2. Conversation Members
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

-- 3. Messages (Indexed for fast 30-row pagination)
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  sender_name text not null default '',
  content text not null default '',
  image_url text not null default '',
  vanish_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_conv_time
  on public.messages(conversation_id, created_at desc);

-- Auto-update conversation preview when a message arrives
create or replace function public.update_conversation_preview()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.conversations
  set
    last_message_text = case
      when length(trim(new.content)) > 0 then left(trim(new.content), 90)
      when length(trim(new.image_url)) > 0 then '📷 Đã gửi một ảnh'
      else 'Tin nhắn mới'
    end,
    last_message_at = new.created_at
  where id = new.conversation_id;
  return new;
end;
$$;

drop trigger if exists trg_update_conversation_preview on public.messages;
create trigger trg_update_conversation_preview
  after insert on public.messages
  for each row
  execute function public.update_conversation_preview();

-- 4. Locket Posts & Reactions (Ready for Wave S2 so you only run SQL once!)
create table if not exists public.locket_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default '',
  image_url text not null,
  caption text not null default '',
  conversation_id uuid references public.conversations(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_locket_posts_time
  on public.locket_posts(created_at desc);

create table if not exists public.locket_reactions (
  post_id uuid not null references public.locket_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('❤️', '😂', '😮', '🔥')),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id, emoji)
);

-- 5. Helper & Secure RPCs
create or replace function public.is_conversation_member(p_conv_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.conversation_members
    where conversation_id = p_conv_id
      and user_id = auth.uid()
  );
$$;

create or replace function public.join_conversation_by_code(p_invite_code text)
returns public.conversations
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := coalesce(auth.jwt() ->> 'email', '');
  v_conv public.conversations;
begin
  if v_uid is null then
    raise exception 'Bạn cần đăng nhập để tham gia nhóm chat.';
  end if;

  select * into v_conv
  from public.conversations
  where invite_code = upper(trim(p_invite_code))
  limit 1;

  if v_conv.id is null then
    raise exception 'Không tìm thấy nhóm chat với mã mời này.';
  end if;

  insert into public.conversation_members (conversation_id, user_id, user_email, role)
  values (v_conv.id, v_uid, v_email, 'member')
  on conflict (conversation_id, user_id) do nothing;

  return v_conv;
end;
$$;

grant execute on function public.join_conversation_by_code(text) to authenticated;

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
    raise exception 'Không tìm thấy tài khoản nào với email này (bạn ấy cần đăng ký Kabanio trước).';
  end if;

  if v_target_id = v_uid then
    raise exception 'Không thể tạo cuộc trò chuyện 1-1 với chính mình.';
  end if;

  -- Reuse existing 1-1 conversation if one already exists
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

grant execute on function public.start_direct_chat(text) to authenticated;

-- 6. Row Level Security
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.locket_posts enable row level security;
alter table public.locket_reactions enable row level security;

drop policy if exists "conv_member_select" on public.conversations;
create policy "conv_member_select" on public.conversations
  for select to authenticated
  using (created_by = auth.uid() or public.is_conversation_member(id));

drop policy if exists "conv_insert_auth" on public.conversations;
create policy "conv_insert_auth" on public.conversations
  for insert to authenticated
  with check (created_by = auth.uid());

drop policy if exists "conv_member_update" on public.conversations;
create policy "conv_member_update" on public.conversations
  for update to authenticated
  using (public.is_conversation_member(id))
  with check (public.is_conversation_member(id));

drop policy if exists "conv_members_select" on public.conversation_members;
create policy "conv_members_select" on public.conversation_members
  for select to authenticated
  using (public.is_conversation_member(conversation_id));

drop policy if exists "conv_members_insert_creator" on public.conversation_members;
create policy "conv_members_insert_creator" on public.conversation_members
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id and c.created_by = auth.uid()
    )
  );

drop policy if exists "conv_members_delete_self" on public.conversation_members;
create policy "conv_members_delete_self" on public.conversation_members
  for delete to authenticated
  using (user_id = auth.uid());

drop policy if exists "messages_member_select" on public.messages;
create policy "messages_member_select" on public.messages
  for select to authenticated
  using (
    public.is_conversation_member(conversation_id)
    and (vanish_at is null or vanish_at > now())
  );

drop policy if exists "messages_member_insert" on public.messages;
create policy "messages_member_insert" on public.messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and public.is_conversation_member(conversation_id)
  );

drop policy if exists "messages_sender_delete" on public.messages;
create policy "messages_sender_delete" on public.messages
  for delete to authenticated
  using (sender_id = auth.uid());

drop policy if exists "locket_select_visible" on public.locket_posts;
create policy "locket_select_visible" on public.locket_posts
  for select to authenticated
  using (
    author_id = auth.uid()
    or conversation_id is null
    or public.is_conversation_member(conversation_id)
  );

drop policy if exists "locket_insert_own" on public.locket_posts;
create policy "locket_insert_own" on public.locket_posts
  for insert to authenticated
  with check (author_id = auth.uid());

drop policy if exists "locket_delete_own" on public.locket_posts;
create policy "locket_delete_own" on public.locket_posts
  for delete to authenticated
  using (author_id = auth.uid());

drop policy if exists "locket_react_all" on public.locket_reactions;
create policy "locket_react_all" on public.locket_reactions
  for select to authenticated using (true);

drop policy if exists "locket_react_insert" on public.locket_reactions;
create policy "locket_react_insert" on public.locket_reactions
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "locket_react_delete" on public.locket_reactions;
create policy "locket_react_delete" on public.locket_reactions
  for delete to authenticated using (user_id = auth.uid());

-- 7. Storage bucket `media` (compressed chat photos, group avatars & Locket posts, max 3MB)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'media',
  'media',
  true,
  3145728,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
on conflict (id) do nothing;

drop policy if exists "media_public_read" on storage.objects;
create policy "media_public_read" on storage.objects
  for select to public
  using (bucket_id = 'media');

drop policy if exists "media_auth_upload" on storage.objects;
create policy "media_auth_upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'media');

drop policy if exists "media_owner_delete" on storage.objects;
create policy "media_owner_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 8. Explicit table-level GRANTs for authenticated role
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
