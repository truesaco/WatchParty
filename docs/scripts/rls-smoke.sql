-- RLS smoke test for docs/03. Run as a superuser after supabase-auth-stub.sql and the schema.
-- Expected: 3 errors (owner self-feature, owner role change, anon match insert) + 'forbidden' for anon admin RPC;
-- owner B sees 0 venues; anon sees the approved featured venue in Miami and no venues in Doral.
\set ON_ERROR_STOP 0
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'),('00000000-0000-0000-0000-00000000000b'),('00000000-0000-0000-0000-0000000000ad');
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
-- admin approves and features
set request.jwt.claim.sub='00000000-0000-0000-0000-0000000000ad';
select public.admin_set_featured((select id from venues limit 1), true);
update venues set status='approved' returning 'admin approved', status, is_featured;
-- anon reads
reset request.jwt.claim.sub; set role anon;
select 'anon sees', name, is_featured from venues;
select 'anon in Miami', name, city, featured, sound_on, special from venues_for_match('2494142', 'Miami');
select 'anon all cities', count(*) from venues_for_match('2494142');
select 'anon in Doral (expect 0)', count(*) from venues_for_match('2494142', 'Doral');
select 'anon cities', city from venue_cities();
insert into matches(id,league_name,home_team,away_team,kickoff_utc) values ('x','x','x','x',now()); -- expect RLS error
select public.admin_set_featured((select id from venues limit 1), false); -- expect error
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
select public.admin_set_credits_over_80(true);
select 'admin sees budget', credits_over_80 from deploy_budget;
set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000a';
select public.admin_set_credits_over_80(false);                       -- expect forbidden
select 'owner sees deploy_log rows', count(*) from deploy_log;        -- expect 0
