-- Example 2: an is_admin() helper the way the Supabase docs recommend:
-- in a NON-exposed schema, security definer, search_path = '', schema-qualified names,
-- called as (select private.is_admin()) inside policies.
-- Run: psql -v ON_ERROR_STOP=1 -f docs/scripts/supabase-auth-stub.sql -f knowledge/supabase-engineer/examples/02-security-definer-helper.sql
begin;
create schema if not exists ex2;
create schema if not exists private;                         -- not listed under "Exposed schemas"
create table ex2.profiles (id uuid primary key, role text not null default 'fan' check (role in ('fan','owner','admin')));
alter table ex2.profiles enable row level security;
grant usage on schema ex2 to authenticated;
grant select on ex2.profiles to authenticated;
create policy own_profile on ex2.profiles for select to authenticated using ((select auth.uid()) = id);

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from ex2.profiles p where p.id = (select auth.uid()) and p.role = 'admin');
$$;
revoke all on function private.is_admin() from public;
grant usage on schema private to authenticated;
grant execute on function private.is_admin() to authenticated;

create table ex2.audit (id serial primary key, note text);
alter table ex2.audit enable row level security;
grant select on ex2.audit to authenticated;
create policy admins_read_audit on ex2.audit for select to authenticated using ((select private.is_admin()));

insert into ex2.profiles values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','admin'), ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','owner');
insert into ex2.audit (note) values ('venue approved');

set local role authenticated;
set local request.jwt.claim.sub = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
do $$ begin
  -- the helper can read profiles the owner cannot see (it runs as its creator)
  assert (select count(*) from ex2.profiles) = 1, 'owner sees only own profile';
  assert private.is_admin() = false, 'owner is not admin';
  assert (select count(*) from ex2.audit) = 0, 'owner cannot read audit';
end $$;
set local request.jwt.claim.sub = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
do $$ begin
  assert private.is_admin() = true, 'admin is admin';
  assert (select count(*) from ex2.audit) = 1, 'admin reads audit';
end $$;
reset role;
-- search_path is pinned in the function definition
do $$ begin
  assert (select proconfig from pg_proc where proname = 'is_admin') = array['search_path=""'], 'search_path must be pinned';
end $$;
select 'OK: example 2 security definer helper checks passed' as result;
rollback;
