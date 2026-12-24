-- Fix PostgreSQL table-level GRANTs for Supabase `authenticated` role.
-- RLS policies still strictly enforce per-project / per-user access on top of these grants.

grant usage on schema public to anon, authenticated;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant usage, select on sequences to authenticated;
