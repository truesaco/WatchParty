-- ============================================================================
-- seed-demo-venues.sql  --  RUN BY HAND in the Supabase SQL editor (D9).
-- ============================================================================
-- Seven MADE-UP demo venues (names end in " (Demo)", is_demo = true, status approved) in Miami (2),
-- Fort Lauderdale, Hollywood, Boca Raton and Doral (2). Two are Featured: La Cancha Social and Gol Norte.
-- Addresses are street intersections in each city: realistic for the Directions link, not a real business.
-- Then it lists them (sound on/off, some specials) on the next upcoming matches found in `matches`
-- (up to 4 matches, the nearest kickoff first; the first match gets all 7 venues, so a fan sees every city).
-- Each venue gets approximate latitude/longitude of its intersection (D25, "Bars near me"); existing demo rows without
-- coordinates are filled by migration 20261213000002.
-- Never use real bar names (D9).
--
-- PREREQUISITES
--   * Migrations are applied and the matches refresh has put upcoming matches in `matches`
--     (without matches the venues are still created and the listings are skipped, with a notice).
--   * At least one admin exists (supabase/manual/promote-admin.sql). The FIRST admin profile
--     (oldest created_at) becomes the owner of the demo venues. No email appears in this file.
-- SAFE TO RE-RUN: venues are matched by name among is_demo venues (never duplicated, never changed);
--   listings upsert on (venue, match), so a re-run attaches the demos to newer matches only if the
--   earlier ones are gone, and refreshes sound/special on existing pairs.
-- HOW THE TRIGGER IS HANDLED: protect_venue_admin_columns forces status 'pending' / not featured for anyone
--   who is not an admin or the service role, and the SQL editor is neither. So this script disables that one
--   trigger inside the transaction and re-enables it before the end. If anything fails, the whole transaction
--   (including the disable) rolls back.
-- SAFETY SWITCH (same as promote-admin.sql): the script ends with `rollback;` so the first run only SHOWS what
--   it would do. Read the output, change the last line to `commit;` and run it again.
-- Before public launch, hide the demos:  update public.venues set status = 'hidden' where is_demo;
-- ============================================================================

begin;

-- 1. OWNER: the first admin profile. Stops here with a clear message if there is none.
do $$
declare v_owner uuid;
begin
  select p.id into v_owner from public.profiles p where p.role = 'admin' order by p.created_at, p.id limit 1;
  if v_owner is null then
    raise exception 'No admin profile found. Sign up, then promote yourself with supabase/manual/promote-admin.sql, then run this seed again.';
  end if;
  execute format('create temp table seed_owner on commit drop as select %L::uuid as id', v_owner);
end $$;

-- 2. VENUES (insert only the ones that are missing)
alter table public.venues disable trigger venues_protect;

insert into public.venues (owner_id, name, address, city, latitude, longitude, sound_default, status, is_demo, is_featured)
select (select id from seed_owner), v.name, v.address, v.city, v.latitude, v.longitude, v.sound_default, 'approved', true, v.is_featured
  from (values
    ('La Cancha Social (Demo)',      'Brickell Ave & SE 8th St',         'Miami', 25.7664, -80.1930, true, true),
    ('Pibe Gol Cantina (Demo)',      'NW 2nd Ave & NW 20th St',          'Miami', 25.7957, -80.1990, false, false),
    ('Gol Norte Sports Bar (Demo)',  'Las Olas Blvd & SE 2nd Ave',       'Fort Lauderdale', 26.1190, -80.1330, false, true),
    ('Offside Social Club (Demo)',   'Hollywood Blvd & N 21st Ave',      'Hollywood', 26.0112, -80.1660, true, false),
    ('Tiki Kick Alehouse (Demo)',    'E Palmetto Park Rd & S Federal Hwy', 'Boca Raton', 26.3500, -80.0830, false, false),
    ('Estadio Verde Grill (Demo)',   'NW 41st St & NW 87th Ave',         'Doral', 25.8140, -80.3380, true, false),
    ('Tribuna 90 Lounge (Demo)',     'NW 107th Ave & NW 58th St',        'Doral', 25.8330, -80.3650, false, false)
  ) as v(name, address, city, latitude, longitude, sound_default, is_featured)
 where not exists (select 1 from public.venues x where x.is_demo and x.name = v.name);

alter table public.venues enable trigger venues_protect;

-- 3. LISTINGS on the next upcoming matches that are in `matches` (rank 1 = nearest kickoff)
create temp table seed_matches on commit drop as
  select id, row_number() over (order by kickoff_utc, id) as rn
    from (select id, kickoff_utc from public.matches
           where kickoff_utc > now() and not postponed
           order by kickoff_utc, id limit 4) m;

insert into public.venue_matches (venue_id, match_id, sound_on, special)
select v.id, m.id, l.sound_on, l.special
  from (values
    ('La Cancha Social (Demo)',     1, true,  'Free arepa with any pitcher'),
    ('La Cancha Social (Demo)',     2, true,  'Doors open 90 minutes before kickoff'),
    ('La Cancha Social (Demo)',     3, true,  null),
    ('Pibe Gol Cantina (Demo)',     1, false, '2x1 draft beer in the first half'),
    ('Pibe Gol Cantina (Demo)',     2, false, null),
    ('Gol Norte Sports Bar (Demo)', 1, false, '$5 wings during the match'),
    ('Gol Norte Sports Bar (Demo)', 2, true,  'Big screen with sound for the main game'),
    ('Gol Norte Sports Bar (Demo)', 3, false, null),
    ('Offside Social Club (Demo)',  1, true,  'Happy hour prices until halftime'),
    ('Offside Social Club (Demo)',  3, true,  null),
    ('Offside Social Club (Demo)',  4, false, 'Kids menu, family friendly'),
    ('Tiki Kick Alehouse (Demo)',   1, false, '$3 tacos all match'),
    ('Tiki Kick Alehouse (Demo)',   2, true,  null),
    ('Estadio Verde Grill (Demo)',  1, true,  'Peruvian snacks and chicha morada special'),
    ('Estadio Verde Grill (Demo)',  2, true,  null),
    ('Estadio Verde Grill (Demo)',  4, true,  'Walk-ins only, first come first served'),
    ('Tribuna 90 Lounge (Demo)',    1, false, null),
    ('Tribuna 90 Lounge (Demo)',    3, true,  '$10 bucket of five bottles')
  ) as l(venue_name, rn, sound_on, special)
  join public.venues v on v.is_demo and v.name = l.venue_name
  join seed_matches m on m.rn = l.rn
on conflict (venue_id, match_id) do update set sound_on = excluded.sound_on, special = excluded.special;

do $$
declare n int;
begin
  select count(*) into n from seed_matches;
  if n = 0 then
    raise notice 'No upcoming matches in `matches` yet: demo venues were created, listings were skipped. Run the match refresh, then run this seed again.';
  else
    raise notice 'Attached the demo venues to % upcoming match(es).', n;
  end if;
end $$;

-- 4. CHECK THE RESULT. Expect 7 rows; 2 featured; every is_demo name ends with (Demo).
select v.name, v.city, v.status, v.is_featured, v.sound_default, count(vm.id) as listings
  from public.venues v left join public.venue_matches vm on vm.venue_id = v.id
 where v.is_demo
 group by v.id order by v.city, v.name;

-- Nothing is saved while this says rollback.
-- >>> change to `commit;` after checking the output, then run the whole script again. <<<
rollback;
