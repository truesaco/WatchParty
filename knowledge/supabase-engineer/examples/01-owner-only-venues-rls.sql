-- Example 1: owners edit only their own venue; anon reads only approved venues.
-- Grants AND policies, (select auth.uid()), to <role>, and tests that check rows (not just "no error").
-- Run on plain Postgres after docs/scripts/supabase-auth-stub.sql:
--   psql -v ON_ERROR_STOP=1 -f docs/scripts/supabase-auth-stub.sql -f knowledge/supabase-engineer/examples/01-owner-only-venues-rls.sql
begin;
create schema if not exists ex1;
create table ex1.venues (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  name text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected'))
);
create index on ex1.venues (owner_id);                      -- policy column is indexed
alter table ex1.venues enable row level security;
revoke all on ex1.venues from anon, authenticated;          -- start from zero, then grant what the app needs
grant usage on schema ex1 to anon, authenticated;
grant select on ex1.venues to anon, authenticated;
grant insert, update on ex1.venues to authenticated;

create policy venues_public_read on ex1.venues for select to anon, authenticated
  using (status = 'approved');
create policy venues_owner_read on ex1.venues for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy venues_owner_insert on ex1.venues for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy venues_owner_update on ex1.venues for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

insert into ex1.venues (owner_id, name, status) values
  ('11111111-1111-1111-1111-111111111111', 'Brickell Pitch Bar (Demo)', 'approved'),
  ('22222222-2222-2222-2222-222222222222', 'Wynwood Goal House (Demo)', 'pending');

-- anon sees only the approved venue
set local role anon;
do $$ begin
  assert (select count(*) from ex1.venues) = 1, 'anon must see 1 approved venue';
end $$;
reset role;

-- owner B cannot update owner A's venue: zero rows, no error (a USING filter raises nothing)
set local role authenticated;
set local request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ declare n int; begin
  update ex1.venues set name = 'hijacked' where owner_id = '11111111-1111-1111-1111-111111111111';
  get diagnostics n = row_count;
  assert n = 0, 'owner B must update 0 rows of owner A';
  assert (select count(*) from ex1.venues) = 2, 'owner B sees approved venue + own pending venue';
end $$;

-- owner B cannot insert a venue for someone else: WITH CHECK raises 42501
do $$ begin
  begin
    insert into ex1.venues (owner_id, name) values ('11111111-1111-1111-1111-111111111111', 'x');
    raise exception 'insert for another owner should have failed';
  exception when insufficient_privilege then null;  -- 42501, as the Supabase docs say
  end;
end $$;

-- owner B CAN update own venue, proven with RETURNING (not just "no error")
do $$ declare v text; begin
  update ex1.venues set name = 'Wynwood Goal House (Demo) - updated'
   where owner_id = '22222222-2222-2222-2222-222222222222' returning name into v;
  assert v = 'Wynwood Goal House (Demo) - updated', 'own update must return the new name';
end $$;
reset role;
select 'OK: example 1 RLS checks passed' as result;
rollback;
