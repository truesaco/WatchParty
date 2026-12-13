-- Local stand-in for Supabase's auth schema and roles, so docs/03 SQL can be tested on plain Postgres 16 (no PostGIS needed, D18).
-- Real Supabase projects already have these. Run: stub -> supabase/migrations/*.sql (in order) -> rls-smoke.sql
-- auth.users has only the columns the migrations read: id, email, raw_user_meta_data, raw_app_meta_data (Supabase has many more).
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema extensions;
grant usage on schema public, extensions, auth to anon, authenticated, service_role;
create table auth.users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb,   -- editable by the user: never trust it for roles
  raw_app_meta_data jsonb     -- e.g. {"provider":"google"}
);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true),''), current_user) $$;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
-- auth.identities: only the columns promote-admin.sql reads (Supabase has more, e.g. provider_id).
create table auth.identities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,                 -- 'email', 'google', ...
  identity_data jsonb,                    -- includes "email"
  created_at timestamptz default now()
);
