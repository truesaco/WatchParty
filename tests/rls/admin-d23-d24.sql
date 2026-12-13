-- tests/rls/admin-d23-d24.sql
-- Role-matrix tests for migration 20261213000000 (D23 admin needs Google, D24 deploy count, manual matches).
-- Run by tests/rls/run.sh, or by hand on a fresh database:
--   psql -v ON_ERROR_STOP=1 -f docs/scripts/supabase-auth-stub.sql -f supabase/migrations/2026121*.sql -f tests/rls/admin-d23-d24.sql
-- Style: assert-based, so a failure STOPS the run with an error. Expected psql errors on a green run: exactly 0.
-- A green run prints "OK: ..." lines and ends with the notice "ALL ADMIN D23/D24 TESTS PASSED".
-- Everything runs in one transaction that is rolled back at the end.
\set ON_ERROR_STOP 1
\set QUIET on
set client_min_messages = notice;
begin;

-- ---------- helpers (schema t, thrown away with the rollback) ----------
create schema t;
grant usage on schema t to public;
create function t.id(n text) returns uuid language sql immutable as
  $$ select ('00000000-0000-0000-0000-' || lpad(n, 12, '0'))::uuid $$;
-- Become a role + a JWT, like PostgREST: sub, role and amr go into request.jwt.claims.
create function t.as_user(p_uid uuid, p_amr jsonb default null, p_role text default 'authenticated')
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), true);
  perform set_config('request.jwt.claims',
    jsonb_strip_nulls(jsonb_build_object('sub', p_uid, 'role', p_role, 'amr', p_amr))::text, true);
  perform set_config('role', p_role, true);
end $$;
create function t.count(p_sql text) returns bigint language plpgsql as $$
declare n bigint;
begin execute 'with q as (' || p_sql || ') select count(*) from q' into n; return n; end $$;
create function t.expect_err(p_sql text, p_state text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlstate = p_state then return; end if;
    raise exception 'wrong error for [%]: expected %, got % (%)', p_sql, p_state, sqlstate, sqlerrm;
  end;
  -- only reached when the statement raised nothing
  raise exception 'expected error % but it succeeded: [%]', p_state, p_sql;
end $$;

-- ---------- fixtures (as the superuser) ----------
insert into auth.users(id, email) values
  (t.id('a1'), 'admin.google@example.com'), (t.id('a2'), 'admin.password@example.com'),
  (t.id('a'),  'owner.a@example.com'),      (t.id('b'),  'owner.b@example.com'),
  (t.id('c'),  'fan.c@example.com');
update public.profiles set role = 'admin' where id in (t.id('a1'), t.id('a2'));
insert into public.matches(id, league_id, league_name, home_team, away_team, kickoff_utc) values
  ('tsdb:1', '4328', 'EPL', 'Arsenal', 'Bournemouth', now() + interval '2 days'),
  ('tsdb:2', '4328', 'EPL', 'Chelsea', 'Everton',     now() + interval '3 days');
insert into public.agent_proposals(agent_id, title, base_sha, files, diff) values ('x', 'p', 'sha', '[]', '');
-- two owners create venues through the API (trigger forces pending, promotes to owner)
select t.as_user(t.id('a'));
insert into public.venues(owner_id, name, address, city) values (t.id('a'), 'Bar A (Demo)', '1 Test St', 'Miami');
select t.as_user(t.id('b'));
insert into public.venues(owner_id, name, address, city) values (t.id('b'), 'Bar B (Demo)', '2 Test St', 'Doral');
insert into public.venue_matches(venue_id, match_id, sound_on)
  select id, 'tsdb:1', true from public.venues where owner_id = t.id('b');
reset role;

-- ---------- 1. is_admin(): password-only admin is NOT an admin, Google admin is ----------
do $$
declare ok jsonb := '[{"method":"oauth","timestamp":1}]'; pw jsonb := '[{"method":"password","timestamp":1}]';
begin
  perform t.as_user(t.id('a1'), ok);
  assert public.is_admin(), 'admin + oauth amr must be admin';
  perform t.as_user(t.id('a1'), pw);
  assert not public.is_admin(), 'admin + password-only amr must NOT be admin';
  perform t.as_user(t.id('a1'), null);
  assert not public.is_admin(), 'admin + no amr claim must NOT be admin';
  perform t.as_user(t.id('a1'), '[{"method":"password","timestamp":1},{"method":"oauth","timestamp":2}]');
  assert public.is_admin(), 'admin whose amr also lists oauth is admin';
  perform t.as_user(t.id('a1'), '[{"method":"otp"},{"method":"magiclink"},{"method":"anonymous"}]');
  assert not public.is_admin(), 'other methods are not Google';
  -- malformed amr values fail closed and never raise
  perform t.as_user(t.id('a1'), '"oauth"');                    assert not public.is_admin(), 'amr string';
  perform t.as_user(t.id('a1'), '{"method":"oauth"}');         assert not public.is_admin(), 'amr object';
  perform t.as_user(t.id('a1'), '["oauth"]');                  assert not public.is_admin(), 'amr array of strings';
  perform t.as_user(t.id('a1'), '[null]');                     assert not public.is_admin(), 'amr [null]';
  perform t.as_user(t.id('a1'), '[]');                         assert not public.is_admin(), 'amr []';
  perform t.as_user(t.id('a1'), '[{"method":["oauth"]}]');     assert not public.is_admin(), 'method is an array';
  perform t.as_user(t.id('a1'), '[{"Method":"oauth"}]');       assert not public.is_admin(), 'wrong key case';
  -- legacy per-claim settings without request.jwt.claims carry no amr: not admin
  perform t.as_user(t.id('a1'), ok);
  perform set_config('request.jwt.claims', '', true);
  assert not public.is_admin(), 'no claims JSON at all must NOT be admin';
  -- a Google session of a NON-admin is not admin (role comes from profiles, never from the token)
  perform t.as_user(t.id('a'), ok);
  assert not public.is_admin(), 'owner with oauth amr is not admin';
  perform t.as_user(t.id('c'), ok);
  assert not public.is_admin(), 'fan with oauth amr is not admin';
  -- the token cannot claim the role
  perform set_config('request.jwt.claims',
    '{"sub":"' || t.id('c') || '","role":"authenticated","user_role":"admin","app_metadata":{"role":"admin"},"user_metadata":{"role":"admin"},"amr":[{"method":"oauth"}]}', true);
  assert not public.is_admin(), 'role claims in the token are ignored';
  -- anon, even with an oauth-looking token
  perform t.as_user(null, ok, 'anon');
  assert not public.is_admin(), 'anon is not admin';
  reset role;
  raise notice 'OK: is_admin() = profile role admin AND amr has method oauth (12 JWT shapes)';
end $$;

-- ---------- 2. admin with a password session: every admin action is refused ----------
do $$
declare pw jsonb := '[{"method":"password","timestamp":1}]'; v uuid;
begin
  select id into v from public.venues where owner_id = t.id('a');
  perform t.as_user(t.id('a2'), pw);
  assert t.count('select 1 from public.venues') = 0, 'password admin sees no pending venues';
  assert t.count($q$update public.venues set status = 'approved' returning 1$q$) = 0, 'password admin cannot approve';
  assert t.count('select 1 from public.profiles') = 1, 'password admin reads only own profile';
  assert t.count('select 1 from public.agent_proposals') = 0, 'password admin cannot read agent_proposals';
  assert t.count('select 1 from public.deploy_budget') = 0, 'password admin cannot read deploy_budget';
  perform t.expect_err(format('select public.admin_set_featured(%L, true)', v), '42501');
  perform t.expect_err($q$select public.admin_add_match('EPL','A','B', now())$q$, '42501');
  perform t.expect_err($q$insert into public.matches(id,league_name,home_team,away_team,kickoff_utc) values ('manual-x','L','H','A',now())$q$, '42501');
  perform t.expect_err('select public.admin_deploy_status()', '42501');
  perform t.expect_err('select public.admin_set_deploy_log_verified(true)', '42501');
  perform t.expect_err('select public.admin_set_credits_over_80(true)', '42501');
  perform t.expect_err(format('select public.admin_set_role(%L, ''owner'')', t.id('c')), '42501');
  -- an owner-less venue edit also fails: the password admin is not the owner either
  assert t.count($q$update public.venues set name = 'x' returning 1$q$) = 0, 'password admin cannot edit venues';
  reset role;
  raise notice 'OK: admin with password-only session is refused everywhere (4 reads, 7 writes/RPCs)';
end $$;

-- ---------- 3. owner: own venue and listings yes; status/featured/owner no ----------
do $$
declare va uuid; vb uuid; n bigint;
begin
  select id into va from public.venues where owner_id = t.id('a');
  select id into vb from public.venues where owner_id = t.id('b');
  perform t.as_user(t.id('a'));
  assert (select status from public.venues where id = va) = 'pending', 'new venue is pending';
  assert (select role from public.profiles where id = t.id('a')) = 'owner', 'creating a venue made A an owner';
  perform t.expect_err('update public.venues set is_featured = true', '42501');
  perform t.expect_err($q$update public.venues set status = 'approved'$q$, '42501');
  perform t.expect_err($q$update public.venues set status = 'hidden'$q$, '42501');
  perform t.expect_err($q$update public.venues set featured_until = now() + interval '30 days'$q$, '42501');
  perform t.expect_err(format('update public.venues set owner_id = %L', t.id('b')), '42501');
  perform t.expect_err(format('select public.admin_set_featured(%L, true)', va), '42501');
  -- a new venue cannot arrive approved or featured
  insert into public.venues(owner_id, name, address, city, status, is_featured, featured_until)
    values (t.id('a'), 'Bar A2 (Demo)', '3 Test St', 'Miami', 'approved', true, now() + interval '1 day');
  assert (select status from public.venues where name = 'Bar A2 (Demo)') = 'pending', 'insert forced to pending';
  assert (select featured_until is null from public.venues where name = 'Bar A2 (Demo)'), 'insert cleared featured_until';
  assert (select is_featured from public.venues where name = 'Bar A2 (Demo)') = false, 'insert forced not featured';
  -- coordinates (D25): the owner sets them on their own venue; out of range, half a pair and other owners' venues fail
  assert t.count(format('update public.venues set latitude = 25.7617, longitude = -80.1918 where id = %L returning 1', va)) = 1, 'owner sets own coordinates';
  assert (select latitude from public.venues where id = va) = 25.7617 and (select longitude from public.venues where id = va) = -80.1918, 'coordinates stuck';
  perform t.expect_err(format('update public.venues set latitude = 91, longitude = 0 where id = %L', va), '23514');
  perform t.expect_err(format('update public.venues set latitude = 0, longitude = -181 where id = %L', va), '23514');
  perform t.expect_err(format('update public.venues set latitude = 10, longitude = null where id = %L', va), '23514');
  perform t.expect_err(format('update public.venues set latitude = null where id = %L', va), '23514');
  assert t.count(format('update public.venues set latitude = null, longitude = null where id = %L returning 1', va)) = 1, 'owner clears coordinates';
  assert t.count(format('update public.venues set latitude = 1, longitude = 1 where id = %L returning 1', vb)) = 0, 'A cannot set B''s coordinates';
  insert into public.venues(owner_id, name, address, city, latitude, longitude)
    values (t.id('a'), 'Bar A3 (Demo)', '4 Test St', 'Miami', 25.77, -80.19);
  assert (select latitude from public.venues where name = 'Bar A3 (Demo)') = 25.77, 'owner inserts a venue with coordinates';
  delete from public.venues where name = 'Bar A3 (Demo)';   -- keep the later venue counts unchanged
  -- the protected columns still hold in the same statement
  perform t.expect_err(format('update public.venues set latitude = 25.7, longitude = -80.1, is_featured = true where id = %L', va), '42501');
  -- owners may not widen the table: B's pending venue is invisible, and a coordinate edit cannot change its owner
  perform t.expect_err(format('update public.venues set latitude = 25.7, longitude = -80.1, owner_id = %L where id = %L', t.id('b'), va), '42501');
  -- own venue: edit, list, update, delete listing
  assert t.count($q$update public.venues set name = 'Bar A (Demo) renamed' where name = 'Bar A (Demo)' returning 1$q$) = 1, 'owner edits own venue';
  assert t.count(format('insert into public.venue_matches(venue_id, match_id, sound_on, special) values (%L, ''tsdb:1'', true, ''2x1 beers'') returning 1', va)) = 1, 'owner lists a match';
  perform t.expect_err(format('insert into public.venue_matches(venue_id, match_id, sound_on) values (%L, ''tsdb:1'', false)', va), '23505');
  assert t.count($q$update public.venue_matches set sound_on = false, special = null where match_id = 'tsdb:1' returning 1$q$) = 1, 'owner updates own listing (B''s is invisible)';
  assert (select sound_on from public.venue_matches where venue_id = va) = false, 'update stuck';
  assert t.count($q$delete from public.venue_matches where match_id = 'tsdb:1' returning 1$q$) = 1, 'owner deletes own listing only';
  assert t.count(format('insert into public.venue_matches(venue_id, match_id, sound_on) values (%L, ''tsdb:2'', true) returning 1', va)) = 1, 'owner lists another match';
  -- the other owner's venue and listings
  perform t.expect_err(format('insert into public.venue_matches(venue_id, match_id, sound_on) values (%L, ''tsdb:2'', true)', vb), '42501');
  assert t.count(format('select 1 from public.venue_matches where venue_id = %L', vb)) = 0, 'A cannot read B''s pending listings';
  assert t.count(format('update public.venue_matches set sound_on = false where venue_id = %L returning 1', vb)) = 0, 'A cannot update B''s listing';
  assert t.count(format('delete from public.venue_matches where venue_id = %L returning 1', vb)) = 0, 'A cannot delete B''s listing';
  assert t.count(format('update public.venues set name = ''hacked'' where id = %L returning 1', vb)) = 0, 'A cannot edit B''s venue';
  -- owners cannot touch matches
  perform t.expect_err($q$select public.admin_add_match('EPL','A','B', now())$q$, '42501');
  perform t.expect_err($q$insert into public.matches(id,source,league_name,home_team,away_team,kickoff_utc) values ('manual-z','manual','L','H','A',now())$q$, '42501');
  assert t.count($q$update public.matches set home_team = 'x' returning 1$q$) = 0, 'owner cannot update matches';
  assert t.count($q$delete from public.matches returning 1$q$) = 0, 'owner cannot delete matches';
  reset role;
  raise notice 'OK: owner cannot set status/featured/owner, can manage own listings only, cannot write matches';
end $$;

-- ---------- 4. fan and anon: no matches, no admin RPCs ----------
do $$
declare va uuid;
begin
  select id into va from public.venues where owner_id = t.id('a') and name like 'Bar A (Demo)%';
  perform t.as_user(t.id('c'));
  perform t.expect_err($q$insert into public.matches(id,league_name,home_team,away_team,kickoff_utc) values ('tsdb:99','L','H','A',now())$q$, '42501');
  perform t.expect_err($q$insert into public.matches(id,source,league_name,home_team,away_team,kickoff_utc) values ('manual-f','manual','L','H','A',now())$q$, '42501');
  assert t.count($q$update public.matches set home_team = 'x' returning 1$q$) = 0, 'fan cannot update matches';
  assert t.count($q$delete from public.matches returning 1$q$) = 0, 'fan cannot delete matches';
  perform t.expect_err($q$select public.admin_add_match('EPL','A','B', now())$q$, '42501');
  perform t.expect_err(format('select public.admin_set_featured(%L, true)', va), '42501');
  perform t.expect_err('select public.admin_deploy_status()', '42501');
  perform t.expect_err('select public.admin_set_deploy_log_verified(true)', '42501');
  perform t.expect_err(format('insert into public.venue_matches(venue_id, match_id, sound_on) values (%L, ''tsdb:1'', true)', va), '42501');
  assert t.count('select 1 from public.matches') = 2, 'fan reads matches';
  assert t.count(format('update public.venues set latitude = 1, longitude = 1 where id = %L returning 1', va)) = 0, 'a fan (not the owner) cannot set coordinates';
  reset role;
  perform t.as_user(null, null, 'anon');
  perform t.expect_err($q$insert into public.matches(id,league_name,home_team,away_team,kickoff_utc) values ('tsdb:98','L','H','A',now())$q$, '42501');
  perform t.expect_err($q$select public.admin_add_match('EPL','A','B', now())$q$, '42501');
  perform t.expect_err('select public.admin_deploy_status()', '42501');
  perform t.expect_err('select public.admin_set_deploy_log_verified(true)', '42501');
  perform t.expect_err('select public.deploy_status()', '42501');
  perform t.expect_err('select public.deploys_this_month()', '42501');
  assert t.count('select 1 from public.matches') = 2, 'anon reads matches';
  assert t.count(format('update public.venues set latitude = 1, longitude = 1 where id = %L returning 1', va)) = 0, 'anon cannot set coordinates (no policy, no grant)';
  perform t.expect_err($q$insert into public.venues(owner_id, name, address, city, latitude, longitude) values (gen_random_uuid(), 'Anon Bar', 'x', 'Miami', 1, 1)$q$, '42501');
  reset role;
  -- signed-in users (any role) cannot call the service-only functions
  perform t.as_user(t.id('a1'), '[{"method":"oauth"}]');
  perform t.expect_err('select public.deploy_status()', '42501');
  perform t.expect_err('select public.deploys_this_month()', '42501');
  perform t.expect_err($q$select public.bump_usage(gen_random_uuid(), 'chat', now())$q$, '42501');
  reset role;
  raise notice 'OK: fan and anon cannot write matches or call admin/service RPCs; even a Google admin cannot call deploy_status()';
end $$;

-- ---------- 5. admin with a Google session: approve, hide, feature, add a manual match ----------
do $$
declare ok jsonb := '[{"method":"oauth","timestamp":1}]'; va uuid; mid text; r record; before_upd timestamptz;
begin
  select id into va from public.venues where owner_id = t.id('a') and name like 'Bar A (Demo)%';
  -- age the venue so the updated_at check can see a change (now() is constant inside one transaction)
  set local session_replication_role = replica;
  update public.venues set updated_at = now() - interval '1 day';
  reset session_replication_role;
  perform t.as_user(t.id('a1'), ok);
  assert t.count('select 1 from public.venues') = 3, 'Google admin sees all venues, including pending';
  assert t.count('select 1 from public.profiles') = 5, 'Google admin reads every profile';
  assert t.count('select 1 from public.agent_proposals') = 1, 'Google admin reads agent_proposals';
  select updated_at into before_upd from public.venues where id = va;
  assert t.count(format('update public.venues set status = ''approved'' where id = %L returning 1', va)) = 1, 'admin approves';
  assert (select updated_at from public.venues where id = va) > before_upd, 'admin update bumps updated_at';
  perform public.admin_set_featured(va, true, null);
  assert (select status = 'approved' and is_featured from public.venues where id = va), 'featured + approved';
  -- manual match
  mid := public.admin_add_match('  EPL ', 'Fulham', 'Brentford', now() + interval '4 days', '4328', ' Craven Cottage ');
  assert mid like 'manual-%', 'manual id prefix';
  assert length(mid) = length('manual-') + 36, 'manual id is manual-<uuid>';
  select * into r from public.matches where id = mid;
  assert r.source = 'manual' and r.league_name = 'EPL' and r.home_team = 'Fulham' and r.stadium = 'Craven Cottage'
         and r.league_id = '4328' and r.status = 'NS' and not r.postponed, 'manual match fields';
  perform t.expect_err($q$select public.admin_add_match('EPL','','B', now())$q$, '22023');
  perform t.expect_err($q$select public.admin_add_match('EPL','A','   ', now())$q$, '22023');
  perform t.expect_err($q$select public.admin_add_match('EPL','A','B', null)$q$, '22023');
  perform t.expect_err($q$select public.admin_add_match(repeat('x', 81),'A','B', now())$q$, '22023');
  -- the table constraint is the backstop for direct inserts
  perform t.expect_err($q$insert into public.matches(id,source,league_name,home_team,away_team,kickoff_utc) values ('tsdb:5','manual','L','H','A',now())$q$, '23514');
  assert t.count($q$insert into public.matches(id,source,league_name,home_team,away_team,kickoff_utc) values ('manual-direct','manual','L','H','A',now()) returning 1$q$) = 1, 'admin direct insert of a well-formed manual match';
  -- the admin can list the manual match on a venue and hide the venue
  assert t.count(format('insert into public.venue_matches(venue_id, match_id, sound_on) values (%L, %L, true) returning 1', va, mid)) = 1, 'admin lists a match';
  assert t.count('select 1 from public.matches where source = ''manual''') = 2, 'two manual matches';
  -- role changes still work, but never to admin
  perform public.admin_set_role(t.id('c'), 'owner');
  perform public.admin_set_role(t.id('c'), 'fan');
  perform t.expect_err(format('select public.admin_set_role(%L, ''admin'')', t.id('c')), '42501');
  reset role;
  -- anon sees the approved featured venue and its listing for the manual match; hiding removes it
  perform t.as_user(null, null, 'anon');
  assert t.count(format('select 1 from public.venues_for_match(%L, ''Miami'')', mid)) = 1, 'anon sees approved venue for the manual match';
  assert t.count('select 1 from public.venue_cities()') = 1, 'one approved city (Miami)';
  assert (select count(*) from public.venues_for_match(mid, 'Miami') where latitude is null and longitude is null) = 1, 'RPC returns null coordinates for a venue without them (D25)';
  reset role;
  perform t.as_user(t.id('a1'), ok);
  assert t.count(format('update public.venues set status = ''hidden'' where id = %L returning 1', va)) = 1, 'admin hides';
  reset role;
  perform t.as_user(null, null, 'anon');
  assert t.count(format('select 1 from public.venues_for_match(%L)', mid)) = 0, 'hidden venue disappears from fans';
  reset role;
  -- the owner still cannot undo it
  perform t.as_user(t.id('a'));
  perform t.expect_err($q$update public.venues set status = 'approved' where name like 'Bar A (Demo)%'$q$, '42501');
  reset role;
  raise notice 'OK: Google admin approves/hides/features, adds manual matches (manual-<uuid>), owner cannot revert';
end $$;

-- ---------- 6. deploys_this_month() = greatest(deploy_log, committed approvals), Eastern month ----------
do $$
declare ms timestamptz := (date_trunc('month', now() at time zone 'America/New_York') at time zone 'America/New_York'); p uuid;
begin
  perform t.as_user(null, null, 'service_role');
  assert public.deploys_this_month() = 0, 'starts at 0';
  insert into public.deploy_log(deploy_id, context) values ('d1', 'production'), ('d2', 'production');
  assert public.deploys_this_month() = 2, 'deploy_log counts production rows';
  insert into public.deploy_log(deploy_id, context) values ('dp', 'deploy-preview');
  assert public.deploys_this_month() = 2, 'non-production rows are ignored';
  insert into public.deploy_log(deploy_id, context, created_at) values ('old', 'production', ms - interval '1 second');
  assert public.deploys_this_month() = 2, 'a row one second before the Eastern month start is last month';
  insert into public.deploy_log(deploy_id, context, created_at) values ('edge', 'production', ms);
  assert public.deploys_this_month() = 3, 'a row at the exact Eastern month start counts';
  -- approvals
  insert into public.agent_proposals(agent_id, title, base_sha, files, diff, status) values
    ('x', 'pending', 's', '[]', '', 'pending'), ('x', 'rejected', 's', '[]', '', 'rejected'),
    ('x', 'approved-not-committed', 's', '[]', '', 'approved'), ('x', 'stale', 's', '[]', '', 'stale');
  assert public.deploys_this_month() = 3, 'only status committed counts';
  insert into public.agent_proposals(agent_id, title, base_sha, files, diff, status) values
    ('x', 'c1', 's', '[]', '', 'committed'), ('x', 'c2', 's', '[]', '', 'committed');
  assert (select count(*) from public.agent_proposals where status = 'committed' and committed_at is not null) = 2, 'trigger stamps committed_at';
  assert public.deploys_this_month() = 3, 'greatest(3 log, 2 approvals) = 3';
  insert into public.agent_proposals(agent_id, title, base_sha, files, diff, status) values ('x', 'c3', 's', '[]', '', 'pending')
    returning id into p;
  update public.agent_proposals set status = 'committed' where id = p;
  assert (select committed_at from public.agent_proposals where id = p) is not null, 'update to committed is stamped';
  assert public.deploys_this_month() = 3, 'greatest(3, 3) = 3';
  insert into public.agent_proposals(agent_id, title, base_sha, files, diff, status) values ('x', 'c4', 's', '[]', '', 'committed');
  assert public.deploys_this_month() = 4, 'approvals win when the deploy log is behind (event never fired)';
  -- The trigger always stamps now() (security review #4), so a backdated fixture needs it off for this one insert.
  reset role;
  alter table public.agent_proposals disable trigger agent_proposals_committed;
  insert into public.agent_proposals(agent_id, title, base_sha, files, diff, status, committed_at) values
    ('x', 'last month', 's', '[]', '', 'committed', ms - interval '1 second');
  alter table public.agent_proposals enable trigger agent_proposals_committed;
  perform t.as_user(null, null, 'service_role');
  -- And with the trigger on, a backdated insert is stamped with now() instead.
  insert into public.agent_proposals(agent_id, title, base_sha, files, diff, status, committed_at) values
    ('x', 'backdated', 's', '[]', '', 'committed', ms - interval '40 days');
  assert (select committed_at from public.agent_proposals where title = 'backdated') > ms, 'a backdated committed_at is replaced by now()';
  delete from public.agent_proposals where title = 'backdated';
  assert public.deploys_this_month() = 4, 'a proposal committed last month is not counted';
  insert into public.deploy_log(deploy_id, context) select 'h' || g, 'production' from generate_series(1, 5) g;
  assert public.deploys_this_month() = 8, 'deploy_log wins when it is ahead (human pushes): 8 log rows vs 4 approvals';
  -- keep the later tests simple: back to 4
  delete from public.deploy_log where deploy_id like 'h%';
  assert public.deploys_this_month() = 4, 'back to 4';
  reset role;
  raise notice 'OK: deploys_this_month() = greatest(production deploy_log rows, committed proposals), Eastern month boundaries';
end $$;

-- ---------- 7. deploy_status() / admin_deploy_status() / verified flag ----------
do $$
declare ok jsonb := '[{"method":"oauth","timestamp":1}]'; s jsonb;
begin
  -- service role: no caller check
  perform t.as_user(null, null, 'service_role');
  s := public.deploy_status();
  assert s = '{"used":4,"limit":10,"stop_at":8,"source":"approvals","credits_over_80":false}'::jsonb, 'service status: ' || s::text;
  reset role;
  -- Google admin: same numbers through the browser-safe wrapper
  perform t.as_user(t.id('a1'), ok);
  s := public.admin_deploy_status();
  assert s = '{"used":4,"limit":10,"stop_at":8,"source":"approvals","credits_over_80":false}'::jsonb, 'admin status: ' || s::text;
  perform public.admin_set_deploy_log_verified(true);
  assert public.admin_deploy_status() ->> 'source' = 'deploy_log', 'verified -> source deploy_log';
  perform public.admin_set_credits_over_80(true);
  s := public.admin_deploy_status();
  assert (s ->> 'credits_over_80')::boolean and s ->> 'source' = 'deploy_log' and (s ->> 'used')::int = 4, 'credits flag flows: ' || s::text;
  -- setting the credits flag again must not clear the verified flag, and vice versa
  perform public.admin_set_credits_over_80(false);
  assert public.admin_deploy_status() ->> 'source' = 'deploy_log', 'credits update keeps verified';
  perform public.admin_set_deploy_log_verified(false);
  assert public.admin_deploy_status() ->> 'source' = 'approvals', 'unverify -> approvals';
  reset role;
  -- the flag survives into a new month (a row of an earlier month is true, this month's default row is false)
  insert into public.deploy_budget(month, deploy_log_verified)
    values ((date_trunc('month', now() at time zone 'America/New_York') - interval '1 month')::date, true);
  perform t.as_user(null, null, 'service_role');
  assert public.deploy_status() ->> 'source' = 'deploy_log', 'verified flag of an earlier month still counts';
  reset role;
  perform t.as_user(t.id('a1'), ok);
  perform public.admin_set_deploy_log_verified(false);
  assert public.admin_deploy_status() ->> 'source' = 'approvals', 'unverify clears every month';
  reset role;
  -- non-admins and password admins are refused (also covered in 2 and 4)
  perform t.as_user(t.id('a'), ok);
  perform t.expect_err('select public.admin_deploy_status()', '42501');
  perform t.as_user(t.id('a2'), '[{"method":"password"}]');
  perform t.expect_err('select public.admin_deploy_status()', '42501');
  reset role;
  raise notice 'OK: deploy_status (service role) and admin_deploy_status (Google admin only) return {used, limit, stop_at, source, credits_over_80}';
end $$;

-- ---------- 8. audit: every admin path goes through is_admin(); definer functions pin search_path ----------
do $$
declare bad text;
begin
  -- no policy decides "admin" by itself: policies must call is_admin()
  select string_agg(tablename || '.' || policyname, ', ') into bad from pg_policies
   where schemaname = 'public' and (coalesce(qual, '') || coalesce(with_check, '')) ilike '%''admin''%';
  assert bad is null, 'policy compares a role literal instead of calling is_admin(): ' || coalesce(bad, '');
  select string_agg(tablename || '.' || policyname, ', ') into bad from pg_policies
   where schemaname = 'public' and policyname ilike '%admin%'
     and (coalesce(qual, '') || coalesce(with_check, '')) not like '%is_admin()%';
  assert bad is null, 'admin policy without is_admin(): ' || coalesce(bad, '');
  assert (select count(*) from pg_policies where schemaname = 'public' and policyname ilike '%admin%') = 10, 'expected 10 admin policies';
  -- only is_admin() and admin_set_role (target check) may mention the literal 'admin'
  select string_agg(proname, ', ') into bad from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and prokind = 'f' and prosrc like '%''admin''%'
     and proname not in ('is_admin', 'admin_set_role');
  assert bad is null, 'function decides admin by itself: ' || coalesce(bad, '');
  -- every admin_* RPC is security definer, pins search_path and checks is_admin() before doing anything
  select string_agg(proname, ', ') into bad from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and proname like 'admin\_%'
     and not (prosecdef and array_to_string(proconfig, ',') like '%search_path=""%' and prosrc like '%if not public.is_admin() then raise exception ''forbidden''%');
  assert bad is null, 'admin RPC without definer/search_path/is_admin guard: ' || coalesce(bad, '');
  assert (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and proname like 'admin\_%') = 6,
    'expected admin_set_featured, admin_set_role, admin_set_credits_over_80, admin_add_match, admin_set_deploy_log_verified, admin_deploy_status';
  select string_agg(proname, ', ') into bad from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and prosecdef and coalesce(array_to_string(proconfig, ','), '') not like '%search_path=""%';
  assert bad is null, 'security definer function without search_path = '''': ' || coalesce(bad, '');
  assert (select provolatile = 's' and prosecdef from pg_proc where proname = 'is_admin' and pronamespace = 'public'::regnamespace), 'is_admin is stable + security definer';
  -- EXECUTE: anon can call none of the admin/service functions; authenticated only the admin_* RPCs
  select string_agg(proname, ', ') into bad from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and (proname like 'admin\_%' or proname in ('deploy_status', 'deploys_this_month', 'bump_usage'))
     and has_function_privilege('anon', p.oid, 'execute');
  assert bad is null, 'anon can execute: ' || coalesce(bad, '');
  select string_agg(proname, ', ') into bad from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and proname in ('deploy_status', 'deploys_this_month', 'bump_usage', 'agent_proposals_stamp_committed')
     and has_function_privilege('authenticated', p.oid, 'execute');
  assert bad is null, 'authenticated can execute service-only function: ' || coalesce(bad, '');
  assert has_function_privilege('service_role', 'public.deploy_status()', 'execute'), 'service role can call deploy_status';
  assert has_function_privilege('anon', 'public.venues_for_match(text, text)', 'execute')
     and has_function_privilege('authenticated', 'public.venues_for_match(text, text)', 'execute'), 'fans can call venues_for_match (D15)';
  assert (select not p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=""'] from pg_proc p where p.oid = 'public.venues_for_match(text, text)'::regprocedure), 'venues_for_match stays security invoker, stable, search_path empty';
  assert (select proargnames[array_length(proargnames, 1) - 1 : array_length(proargnames, 1)] = array['latitude','longitude'] and array_length(proargnames, 1) = 15
            from pg_proc where oid = 'public.venues_for_match(text, text)'::regprocedure), 'venues_for_match returns latitude, longitude last';
  raise notice 'OK: audit of policies, admin RPCs, search_path and EXECUTE grants';
end $$;

rollback;
\echo ALL ADMIN D23/D24 TESTS PASSED
