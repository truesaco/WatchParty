-- RLS smoke test for docs/03. Run as a superuser after supabase-auth-stub.sql and the schema.
-- Expected: 3 errors (owner self-feature, owner role change, anon match insert) + 'forbidden' for anon admin RPC;
-- owner B sees 0 venues; anon sees the approved featured venue ~1.5 km away.
\set ON_ERROR_STOP 0
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'),('00000000-0000-0000-0000-00000000000b'),('00000000-0000-0000-0000-0000000000ad');
update profiles set role='admin' where id='00000000-0000-0000-0000-0000000000ad';
insert into matches(id,league_name,home_team,away_team,kickoff_utc) values ('2494142','EPL','Arsenal','Bournemouth','2026-12-13T14:00:00Z');
-- owner A creates venue, tries to self-feature
set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000a';
insert into venues(owner_id,name,address,city,location,status,is_featured) values ((select auth.uid()),'Bar A','1 St','Miami','SRID=4326;POINT(-80.19 25.77)','approved',true);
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
select 'anon nearby', name, round(distance_m) d, featured, sound_on, special from venues_for_match('2494142', 25.78, -80.20);
insert into matches(id,league_name,home_team,away_team,kickoff_utc) values ('x','x','x','x',now()); -- expect RLS error
select public.admin_set_featured((select id from venues limit 1), false); -- expect error
