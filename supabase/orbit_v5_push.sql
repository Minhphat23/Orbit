-- Orbit v3.1 — Firebase Cloud Messaging (FCM) Push + Android 11+ Bubbles RPC
-- Safe & idempotent. Run ONCE in Supabase SQL Editor.

create table if not exists public.push_tokens (
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null,
  platform text not null default 'android',
  updated_at timestamptz not null default now(),
  primary key (user_id, token)
);

alter table public.push_tokens enable row level security;

drop policy if exists "push_tokens_own" on public.push_tokens;
create policy "push_tokens_own" on public.push_tokens
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Secure RPC: returns active FCM tokens of all OTHER non-muted members in a conversation.
-- Only callable by a verified member of `p_conv_id`.
create or replace function public.get_conversation_push_tokens(p_conv_id uuid)
returns table (
  user_id uuid,
  token text,
  platform text
)
language sql
security definer
set search_path = public
stable
as $$
  select
    pt.user_id,
    pt.token,
    pt.platform
  from public.conversation_members cm
  join public.push_tokens pt on pt.user_id = cm.user_id
  where cm.conversation_id = p_conv_id
    and public.is_conversation_member(p_conv_id)
    and cm.user_id <> auth.uid()
    and coalesce(cm.is_muted, false) = false
    and length(trim(pt.token)) > 10;
$$;

grant execute on function public.get_conversation_push_tokens(uuid) to authenticated;
grant select, insert, update, delete on public.push_tokens to authenticated;

notify pgrst, 'reload schema';
