-- tests/rls/seed-demo.sql: checks supabase/manual/seed-demo-venues.sql. Called by tests/rls/run.sh, which runs
-- the seed (with its final `rollback;` swapped for `commit;`) once, then this file, then the seed again, then this file.
-- Expected psql errors: 0.
\set ON_ERROR_STOP 1
do $$
begin
  assert (select count(*) from public.venues where is_demo) = 7, 'seven demo venues (no duplicates after a re-run)';
  assert (select count(*) from public.venues where is_demo and name like '% (Demo)') = 7, 'every demo name ends with (Demo)';
  assert (select count(*) from public.venues where is_demo and status = 'approved') = 7, 'all approved';
  assert (select count(*) from public.venues where is_demo and is_featured) = 2, 'two featured';
  assert (select count(distinct city) from public.venues where is_demo) = 5, 'five cities';
  assert (select count(*) from public.venues where is_demo and city in ('Miami','Fort Lauderdale','Hollywood','Boca Raton','Doral')) = 7, 'cities are the planned five';
  assert (select count(*) from public.venues v join public.profiles p on p.id = v.owner_id where v.is_demo and p.role = 'admin') = 7, 'owned by an admin';
  assert (select count(*) from public.venue_matches vm join public.venues v on v.id = vm.venue_id where v.is_demo) = 18, 'eighteen listings (4 matches present)';
  assert (select count(distinct match_id) from public.venue_matches vm join public.venues v on v.id = vm.venue_id where v.is_demo) = 4, 'four matches used';
  assert (select count(*) from public.venue_matches vm join public.venues v on v.id = vm.venue_id where v.is_demo and vm.sound_on) > 0
     and (select count(*) from public.venue_matches vm join public.venues v on v.id = vm.venue_id where v.is_demo and not vm.sound_on) > 0, 'mix of sound on/off';
  assert (select count(*) from public.venue_matches vm join public.venues v on v.id = vm.venue_id where v.is_demo and vm.special is not null) > 0, 'some specials';
  assert (select min(kickoff_utc) from public.matches m join public.venue_matches vm on vm.match_id = m.id) > now(), 'only upcoming matches';
  -- the first (nearest) match has all seven venues
  assert (select count(*) from public.venue_matches where match_id = (select id from public.matches where kickoff_utc > now() order by kickoff_utc, id limit 1)) = 7, 'nearest match has 7 venues';
  assert (select count(*) from public.venues where is_demo and latitude is not null and longitude is not null) = 7, 'all seven demo venues have coordinates (D25)';
  assert (select count(*) from public.venues where is_demo and latitude between 25 and 27 and longitude between -81 and -80) = 7, 'demo coordinates are in South Florida';
  assert (select count(*) from pg_trigger where tgname = 'venues_protect' and tgenabled = 'O') = 1, 'protect trigger is enabled again';
  raise notice 'OK: seed-demo-venues.sql result';
end $$;
-- a fan sees them through the public RPC (anon role)
set role anon;
do $$
declare m text;
begin
  select id into m from public.matches where kickoff_utc > now() order by kickoff_utc, id limit 1;
  assert (select count(*) from public.venues_for_match(m)) = 7, 'anon sees 7 venues on the nearest match';
  assert (select count(*) from public.venues_for_match(m, 'Doral')) = 2, 'two in Doral';
  assert (select name from public.venues_for_match(m, 'Miami') limit 1) = 'La Cancha Social (Demo)', 'featured Miami venue first';
  assert (select count(*) from public.venues_for_match(m) where latitude is not null and longitude is not null) = 7, 'the RPC returns the coordinates (D25)';
  assert (select count(*) from public.venue_cities()) = 5, 'five cities in the picker';
  raise notice 'OK: anon sees the demo venues through venues_for_match / venue_cities';
end $$;
reset role;
