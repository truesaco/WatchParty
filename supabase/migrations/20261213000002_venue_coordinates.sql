-- WatchParty migration 5: venue coordinates for "Bars near me" (D25, replaces D18).
-- Requires the earlier migrations. Apply by hand after the security review; agents cannot push supabase/**.
-- Idempotent where reasonable: safe to run twice. Tested with tests/rls/run.sh on plain Postgres 16.
--
-- Plain double precision, no PostGIS. The browser computes the distance (haversine); the position of the
-- fan never reaches the database. Owners set the coordinates of their own venue through the existing
-- policies: protect_venue_admin_columns() guards only status, is_featured, featured_until and owner_id,
-- and the table-level grant to `authenticated` already covers the new columns. Nothing is loosened.

-- ---------- 1. columns and checks ----------
alter table public.venues add column if not exists latitude  double precision;
alter table public.venues add column if not exists longitude double precision;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.venues'::regclass and conname = 'venues_latitude_range') then
    alter table public.venues add constraint venues_latitude_range
      check (latitude is null or latitude between -90 and 90);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.venues'::regclass and conname = 'venues_longitude_range') then
    alter table public.venues add constraint venues_longitude_range
      check (longitude is null or longitude between -180 and 180);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.venues'::regclass and conname = 'venues_coordinates_pair') then
    alter table public.venues add constraint venues_coordinates_pair
      check ((latitude is null) = (longitude is null));
  end if;
end $$;

comment on column public.venues.latitude  is 'WGS84 degrees, -90..90. Set with longitude or not at all. Owner geocodes once (D25).';
comment on column public.venues.longitude is 'WGS84 degrees, -180..180. Set with latitude or not at all. Owner geocodes once (D25).';

-- ---------- 2. venues_for_match returns the coordinates (last two columns) ----------
-- The return type changes, so create or replace is not enough. Same args, security invoker, stable,
-- search_path = ''. Order unchanged (featured first, then name): with a location the browser re-sorts by
-- distance (venues without coordinates last, then by name); the featured badge stays (D25).
drop function if exists public.venues_for_match(text, text);
create function public.venues_for_match(p_match text, p_city text default null)
returns table (venue_id uuid, name text, address text, city text, phone text, website text,
               is_demo boolean, featured boolean, sound_on boolean, special text, notes text,
               latitude double precision, longitude double precision)
language sql stable security invoker set search_path = '' as $$
  select v.id, v.name, v.address, v.city, v.phone, v.website, v.is_demo,
         (v.is_featured and (v.featured_until is null or v.featured_until > now())),
         vm.sound_on, vm.special, vm.notes, v.latitude, v.longitude
    from public.venue_matches vm
    join public.venues v on v.id = vm.venue_id
   where vm.match_id = p_match
     and v.status = 'approved'
     and (p_city is null or v.city = p_city)
   order by 8 desc, 2 asc;    -- featured first, then by name
$$;
-- Grants: the function had no explicit grant or revoke (PUBLIC keeps the default EXECUTE, which covers
-- anon, authenticated and service_role). A new function gets the same defaults; the grant below only makes
-- the three API roles explicit and changes nothing for anyone else. RLS on venues still filters the rows.
grant execute on function public.venues_for_match(text, text) to anon, authenticated, service_role;

-- ---------- 3. demo venues (D9): approximate points of their intersections ----------
-- No-op when a demo venue is absent. Only fills venues that have no coordinates yet.
update public.venues v set latitude = c.lat, longitude = c.lng
  from (values
    ('La Cancha Social (Demo)',      25.7664, -80.1930),  -- Brickell Ave & SE 8th St, Miami
    ('Pibe Gol Cantina (Demo)',      25.7957, -80.1990),  -- NW 2nd Ave & NW 20th St, Miami
    ('Gol Norte Sports Bar (Demo)',  26.1190, -80.1330),  -- Las Olas Blvd & SE 2nd Ave, Fort Lauderdale
    ('Offside Social Club (Demo)',   26.0112, -80.1660),  -- Hollywood Blvd & N 21st Ave, Hollywood
    ('Tiki Kick Alehouse (Demo)',    26.3500, -80.0830),  -- E Palmetto Park Rd & S Federal Hwy, Boca Raton
    ('Estadio Verde Grill (Demo)',   25.8140, -80.3380),  -- NW 41st St & NW 87th Ave, Doral
    ('Tribuna 90 Lounge (Demo)',     25.8330, -80.3650)   -- NW 107th Ave & NW 58th St, Doral
  ) as c(name, lat, lng)
 where v.is_demo and v.name = c.name and v.latitude is null and v.longitude is null;
