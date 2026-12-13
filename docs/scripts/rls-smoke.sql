-- RLS smoke test for docs/03 (schema in supabase/migrations/). Run as a superuser, in this order:
--   docs/scripts/supabase-auth-stub.sql -> supabase/migrations/*.sql -> this file.
-- (D23: admin steps send a Google-shaped JWT via request.jwt.claims. The password-only admin cases are in tests/rls/admin-d23-d24.sql, run by tests/rls/run.sh.)
-- Run it with psql WITHOUT ON_ERROR_STOP (the errors below are the point). Expected, in order, exactly 18 errors:
--   1 owner A self-feature           'Only an admin can change status, featured or owner'
--   2 owner A role change            'permission denied for table profiles'
--   3 anon match insert              'new row violates row-level security policy for table "matches"'
--   4 anon admin_set_featured        'permission denied for function admin_set_featured'   (EXECUTE revoked from public, anon)
--   5 anon admin_set_role            'permission denied for function admin_set_role'
--   6 anon admin_set_credits_over_80 'permission denied for function admin_set_credits_over_80'
--   7 anon deploys_this_month        'permission denied for function deploys_this_month'
--   8 anon bump_usage                'permission denied for function bump_usage'
--   9 duplicate deploy_log d1        'duplicate key value violates unique constraint "deploy_log_pkey"'
--  10 owner A admin_set_credits_over_80  'forbidden'   (authenticated may execute; the function body refuses non-admins)
--  11 fan C update role='admin'      'permission denied for table profiles'
--  12 fan C update role='owner'      'permission denied for table profiles'
--  13 fan C insert into profiles     'permission denied for table profiles'   (insert revoked from authenticated)
--  14 fan C delete from profiles     'permission denied for table profiles'   (delete revoked from authenticated)
--  15 fan C venue website javascript: 'violates check constraint "venues_website_check"'
--  16 admin_set_role(..., 'admin')   'admin roles are changed only in the SQL editor'
--  17 admin_set_role(admin, 'fan')   'admin roles are changed only in the SQL editor'
--  18 anon insert into profiles      'permission denied for table profiles'
-- Expected results: owner B sees 0 venues; anon sees the approved featured venue in Miami and none in Doral;
-- a user reads only their own profile (1 row), admin reads all 7; display_name is updatable;
-- the email sign-up gets role fan + display_name from the email prefix; the Google-shaped sign-up
-- ({"full_name":"Ana Gómez"}, provider google) gets role fan + display_name 'Ana Gómez';
-- a 'role: admin' in user or app metadata is ignored (fan); anon sees 0 profiles.
\set ON_ERROR_STOP 0
insert into auth.users(id) values ('00000000-0000-0000-0000-00000000000a'),('00000000-0000-0000-0000-00000000000b'),('00000000-0000-0000-0000-0000000000ad');
update profiles set role='admin' where id='00000000-0000-0000-0000-0000000000ad';
insert into matches(id,league_name,home_team,away_team,kickoff_utc) values ('2494142','EPL','Arsenal','Bournemouth','2026-12-13T14:00:00Z');
-- owner A creates venue, tries to self-feature
set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000a';
insert into venues(owner_id,name,address,city,status,is_featured) values ((select auth.uid()),'Bar A','1 St','Miami','approved',true);
select 'A after insert', status, is_featured from venues;
select 'A role', role from profiles;
update venues set is_featured=true;                                  -- expect error
update venues set name='Bar A2' returning 'A rename ok', name;
update profiles set role='admin';                                     -- expect permission denied
insert into venue_matches(venue_id,match_id,sound_on,special) select id,'2494142',true,'$5 beers' from venues;
-- owner B cannot see/edit A
set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000b';
select 'B sees venues', count(*) from venues;
update venues set name='hacked' returning 'B UPDATED (BAD)';
insert into venue_matches(venue_id,match_id,sound_on) select id,'2494142',false from venues;  -- 0 rows visible
-- admin approves and features (the admin signs in with Google: amr has method 'oauth', D23; tests/rls/ covers the password case)
set request.jwt.claim.sub='00000000-0000-0000-0000-0000000000ad';
set request.jwt.claims='{"sub":"00000000-0000-0000-0000-0000000000ad","amr":[{"method":"oauth","timestamp":1}]}';  -- admin = Google session (D23)
select public.admin_set_featured((select id from venues limit 1), true);
update venues set status='approved' returning 'admin approved', status, is_featured;
-- anon reads
reset request.jwt.claim.sub; reset request.jwt.claims; set role anon;
select 'anon sees', name, is_featured from venues;
select 'anon in Miami', name, city, featured, sound_on, special from venues_for_match('2494142', 'Miami');
select 'anon all cities', count(*) from venues_for_match('2494142');
select 'anon in Doral (expect 0)', count(*) from venues_for_match('2494142', 'Doral');
select 'anon cities', city from venue_cities();
insert into matches(id,league_name,home_team,away_team,kickoff_utc) values ('x','x','x','x',now()); -- expect RLS error
select public.admin_set_featured((select id from venues limit 1), false); -- expect permission denied for function
select public.admin_set_role('00000000-0000-0000-0000-00000000000c','owner'); -- expect permission denied for function
select public.admin_set_credits_over_80(true);                        -- expect permission denied for function
-- Agent Console tables (doc 06 §7). Expected: anon cannot call deploys_this_month or bump_usage (2 permission errors);
-- the service role logs 2 production deploys (the repeated ID is rejected) and sees 2; the admin sets the credit flag; owner A gets 'forbidden'.
select public.deploys_this_month();                                   -- expect permission denied
select public.bump_usage('00000000-0000-0000-0000-00000000000a','chat',now()); -- expect permission denied
reset role; set role service_role;
insert into deploy_log(deploy_id,commit_ref,context) values ('d1','abc','production'),('d2','def','production');
insert into deploy_log(deploy_id,commit_ref,context) values ('d1','abc','production');   -- expect duplicate key error
select 'deploys this month', public.deploys_this_month();
select 'usage', public.bump_usage('00000000-0000-0000-0000-00000000000a','chat',date_trunc('hour',now())), public.bump_usage('00000000-0000-0000-0000-00000000000a','chat',date_trunc('hour',now()));
reset role; set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-0000000000ad';
set request.jwt.claims='{"sub":"00000000-0000-0000-0000-0000000000ad","amr":[{"method":"oauth","timestamp":1}]}';  -- admin = Google session (D23)
select public.admin_set_credits_over_80(true);
select 'admin sees budget', credits_over_80 from deploy_budget;
reset request.jwt.claims; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000a';
select public.admin_set_credits_over_80(false);                       -- expect forbidden
select 'owner sees deploy_log rows', count(*) from deploy_log;        -- expect 0

-- ===== Auth profiles and roles (D21, D22) =====
reset role; reset request.jwt.claim.sub;
-- Email+password sign-up (fan C), Google-shaped sign-up (G), and two sign-ups that try to smuggle in role 'admin' (E: user metadata, F: app metadata).
insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data) values
 ('00000000-0000-0000-0000-00000000000c','carla.fan@example.com','{}'::jsonb,'{"provider":"email","providers":["email"]}'),
 ('00000000-0000-0000-0000-0000000000a9','ana@example.com',
  '{"full_name":"Ana Gómez","name":"Ana G","avatar_url":"https://example.com/a.png","iss":"https://accounts.google.com"}'::jsonb,'{"provider":"google","providers":["google"]}'),
 ('00000000-0000-0000-0000-0000000000e1','evil@example.com','{"role":"admin","full_name":"Evil"}'::jsonb,'{"provider":"email"}'),
 ('00000000-0000-0000-0000-0000000000e2','evil2@example.com','{}'::jsonb,'{"role":"admin","provider":"email"}');
select 'profile of email user (expect fan, carla.fan)', role, display_name from profiles where id='00000000-0000-0000-0000-00000000000c';
select 'profile of Google user (expect fan, Ana Gómez)', role, display_name from profiles where id='00000000-0000-0000-0000-0000000000a9';
select 'metadata role ignored (expect fan, fan)', (select role from profiles where id='00000000-0000-0000-0000-0000000000e1'), (select role from profiles where id='00000000-0000-0000-0000-0000000000e2');
-- fan C: reads only own profile, can edit display_name, cannot touch role
set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000c';
select 'fan C sees profiles (expect 1)', count(*), min(display_name) from profiles;
update profiles set display_name='Carla' returning 'fan C display_name ok', display_name;
update profiles set role='admin';                                     -- expect permission denied
update profiles set role='owner' where id=(select auth.uid());        -- expect permission denied
update profiles set display_name='hacked' where id='00000000-0000-0000-0000-00000000000a' returning 'C UPDATED A (BAD)';  -- 0 rows
select 'C still fan', role from profiles;
insert into profiles(id) values (gen_random_uuid());                  -- expect permission denied (insert revoked)
delete from profiles where id=(select auth.uid());                    -- expect permission denied (delete revoked)
-- fan C creates a venue -> becomes owner, status forced to pending
insert into venues(owner_id,name,address,city,website) values ((select auth.uid()),'Bar C','2 St','Miami','https://barc.example.com');
select 'C after venue (expect owner)', role from profiles;
insert into venues(owner_id,name,address,city,website) values ((select auth.uid()),'Bar C2','3 St','Miami','javascript:alert(1)');  -- expect check violation (D21)
-- owner A: own profile only
set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000a';
select 'owner A sees profiles (expect 1)', count(*) from profiles;
-- admin: reads all profiles; admin_set_role refuses admin (D21), works for owner/fan
set request.jwt.claim.sub='00000000-0000-0000-0000-0000000000ad';
set request.jwt.claims='{"sub":"00000000-0000-0000-0000-0000000000ad","amr":[{"method":"oauth","timestamp":1}]}';  -- admin = Google session (D23)
select 'admin sees profiles (expect 7)', count(*) from profiles;
select public.admin_set_role('00000000-0000-0000-0000-00000000000c','admin');   -- expect error: admin roles are changed only in the SQL editor
select public.admin_set_role('00000000-0000-0000-0000-0000000000ad','fan');     -- expect same error (cannot demote an admin)
select public.admin_set_role('00000000-0000-0000-0000-0000000000a9','owner');
select 'admin_set_role to owner ok', role from profiles where id='00000000-0000-0000-0000-0000000000a9';
-- anon: no profiles at all
reset request.jwt.claim.sub; reset request.jwt.claims; set role anon;
select 'anon sees profiles (expect 0)', count(*) from profiles;       -- RLS: no policy for anon
insert into profiles(id) values (gen_random_uuid());                  -- expect permission denied (insert revoked)
reset role;
