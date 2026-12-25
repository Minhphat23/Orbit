-- Orbit v2.1 Migration — Pin Conversations (Friends / Groups)
-- Safe & idempotent. Run once in Supabase SQL Editor (also works immediately via local fallback).

alter table public.conversation_members
  add column if not exists is_pinned boolean not null default false;

notify pgrst, 'reload schema';
