-- WatchParty migration 1 of 2: auth profiles, roles, venues, matches, RLS (docs/03-data-model-and-rls.md, D18, D21, D22).
-- Source of truth for the schema. Apply by hand (SQL editor or `supabase db push`); agents cannot push supabase/**.
-- Verified on plain Postgres 16 with docs/scripts/supabase-auth-stub.sql + docs/scripts/rls-smoke.sql.
-- Do not edit after it is applied: add a new migration instead.

-- No extensions needed. v1 filters venues by city, without PostGIS (decision D18).

-- ---------- profiles & roles ----------
create type public.app_role as enum ('fan', 'owner', 'admin');

create table public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  role         public.app_role not null default 'fan',
  display_name text,
  created_at   timestamptz not null default now()
);

-- Create a profile automatically at sign-up. Role is always 'fan'.
-- Becoming an owner happens when the user creates a venue (see the venues insert policy).
-- Works for email+password and for Google (OAuth) sign-ups. display_name comes from the
-- provider's profile data (Google sends full_name and name) or else the email prefix.
-- The role is NEVER read from metadata: raw_user_meta_data is editable by the user.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, role, display_name)
  values (
    new.id,
    'fan',
    left(coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
      nullif(btrim(split_part(coalesce(new.email, ''), '@', 1)), '')
    ), 80)
  );
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Role helpers (security definer = they bypass RLS on profiles, which avoids recursion)
create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                 where id = (select auth.uid()) and role = 'admin');
$$;

-- ---------- matches (filled by the server, read by everyone) ----------
create table public.matches (
  id           text primary key,                    -- TheSportsDB idEvent, or 'manual-<uuid>'
  source       text not null default 'thesportsdb' check (source in ('thesportsdb','manual')),
  league_id    text,
  league_name  text not null,
  season       text,
  round        int,
  home_team    text not null,
  away_team    text not null,
  home_badge   text,
  away_badge   text,
  kickoff_utc  timestamptz not null,
  status       text not null default 'NS',
  postponed    boolean not null default false,
  stadium      text,
  updated_at   timestamptz not null default now()
);
create index matches_kickoff_idx on public.matches (kickoff_utc);
create index matches_league_kickoff_idx on public.matches (league_id, kickoff_utc);

-- ---------- venues (bars) ----------
create table public.venues (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references public.profiles(id) on delete cascade,
  name            text not null check (char_length(name) between 2 and 120),
  address         text not null,
  city            text not null check (char_length(city) between 2 and 60),  -- the fan's filter (D18): Miami, Fort Lauderdale, Doral …
  phone           text,
  website         text check (website is null or website ~* '^https?://[^[:space:]<>"]+$'),  -- D21: no javascript: or other schemes
  photo_url       text,
  sound_default   boolean not null default true,
  is_demo         boolean not null default false,       -- D9: made-up demo venue, name ends with ' (Demo)'
  -- columns only an admin may change:
  status          text not null default 'pending' check (status in ('pending','approved','hidden')),
  is_featured     boolean not null default false,
  featured_until  timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index venues_owner_idx on public.venues (owner_id);
create index venues_city_idx on public.venues (city) where status = 'approved';

-- ---------- which venue shows which match ----------
create table public.venue_matches (
  id          uuid primary key default gen_random_uuid(),
  venue_id    uuid not null references public.venues(id) on delete cascade,
  match_id    text not null references public.matches(id) on delete cascade,
  sound_on    boolean not null,
  special     text check (char_length(special) <= 280),
  notes       text check (char_length(notes) <= 500),
  created_at  timestamptz not null default now(),
  unique (venue_id, match_id)
);
create index venue_matches_match_idx on public.venue_matches (match_id);
create index venue_matches_venue_idx on public.venue_matches (venue_id);

-- Helper: does the current user own this venue?
create function public.owns_venue(v uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.venues
                 where id = v and owner_id = (select auth.uid()));
$$;

-- ---------- row level security ----------
alter table public.profiles      enable row level security;
alter table public.matches       enable row level security;
alter table public.venues        enable row level security;
alter table public.venue_matches enable row level security;

-- profiles: you see and edit yourself. Admins see everyone.
create policy "profiles: read own" on public.profiles for select to authenticated
  using ( id = (select auth.uid()) or (select public.is_admin()) );
create policy "profiles: update own" on public.profiles for update to authenticated
  using ( id = (select auth.uid()) ) with check ( id = (select auth.uid()) );
-- Users must not promote themselves: only display_name is updatable by the authenticated role.
revoke update on public.profiles from authenticated;
grant  update (display_name) on public.profiles to authenticated;
-- Role changes go through the admin RPC below (security definer).
-- Nobody creates or deletes profiles through the API: the sign-up trigger inserts (as the table owner),
-- and deleting a user cascades from auth.users.
revoke insert, delete on public.profiles from anon, authenticated;

-- matches: public read. Only the server (service_role, which bypasses RLS) or an admin writes.
create policy "matches: public read" on public.matches for select to anon, authenticated
  using ( true );
create policy "matches: admin write" on public.matches for all to authenticated
  using ( (select public.is_admin()) ) with check ( (select public.is_admin()) );

-- venues: the public sees approved venues. Owners see their own (any status). Admins see all.
create policy "venues: public read approved" on public.venues for select to anon, authenticated
  using ( status = 'approved' );
create policy "venues: owner read own" on public.venues for select to authenticated
  using ( owner_id = (select auth.uid()) );
create policy "venues: admin read all" on public.venues for select to authenticated
  using ( (select public.is_admin()) );

create policy "venues: owner insert" on public.venues for insert to authenticated
  with check ( owner_id = (select auth.uid()) );
create policy "venues: owner update own" on public.venues for update to authenticated
  using ( owner_id = (select auth.uid()) ) with check ( owner_id = (select auth.uid()) );
create policy "venues: owner delete own" on public.venues for delete to authenticated
  using ( owner_id = (select auth.uid()) );
create policy "venues: admin all" on public.venues for all to authenticated
  using ( (select public.is_admin()) ) with check ( (select public.is_admin()) );

-- Guard the admin-only columns. RLS is row-level, so an owner policy alone would let owners
-- set is_featured = true. Admins also use the 'authenticated' Postgres role, so column grants
-- alone would block admins too. A trigger can tell them apart.
create function public.protect_venue_admin_columns() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_admin() or (select auth.role()) = 'service_role' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.status := 'pending'; new.is_featured := false; new.featured_until := null;
  else
    if new.status is distinct from old.status
       or new.is_featured is distinct from old.is_featured
       or new.featured_until is distinct from old.featured_until
       or new.owner_id is distinct from old.owner_id then
      raise exception 'Only an admin can change status, featured or owner' using errcode = '42501';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger venues_protect before insert or update on public.venues
  for each row execute function public.protect_venue_admin_columns();

-- Promote a fan to owner the first time they create a venue.
create function public.promote_to_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set role = 'owner' where id = new.owner_id and role = 'fan';
  return new;
end $$;
create trigger venues_promote after insert on public.venues
  for each row execute function public.promote_to_owner();

-- venue_matches: the public sees listings of approved venues. Owners manage their own.
create policy "vm: public read" on public.venue_matches for select to anon, authenticated
  using ( exists (select 1 from public.venues v where v.id = venue_id and v.status = 'approved') );
create policy "vm: owner read own" on public.venue_matches for select to authenticated
  using ( (select public.owns_venue(venue_id)) );
create policy "vm: owner write own" on public.venue_matches for all to authenticated
  using ( (select public.owns_venue(venue_id)) ) with check ( (select public.owns_venue(venue_id)) );
create policy "vm: admin all" on public.venue_matches for all to authenticated
  using ( (select public.is_admin()) ) with check ( (select public.is_admin()) );

-- ---------- admin RPCs ----------
create function public.admin_set_featured(p_venue uuid, p_featured boolean, p_until timestamptz default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.venues set is_featured = p_featured,
         featured_until = case when p_featured then p_until else null end
   where id = p_venue;
end $$;

create function public.admin_set_role(p_user uuid, p_role public.app_role)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  -- D21: admins are created and removed only in the SQL editor, never through this function
  if p_role = 'admin' or exists (select 1 from public.profiles where id = p_user and role = 'admin') then
    raise exception 'admin roles are changed only in the SQL editor' using errcode = '42501';
  end if;
  update public.profiles set role = p_role where id = p_user;
end $$;

-- Postgres grants EXECUTE to PUBLIC on every new function, and Supabase's default privileges also grant
-- it to anon and authenticated directly. So revoke from public AND anon, then grant back to authenticated.
revoke execute on function public.admin_set_featured(uuid, boolean, timestamptz), public.admin_set_role(uuid, public.app_role)
  from public, anon;
grant  execute on function public.admin_set_featured(uuid, boolean, timestamptz), public.admin_set_role(uuid, public.app_role)
  to authenticated;
-- Trigger functions are never called through the API. (EXECUTE is checked only when a trigger is created.)
revoke execute on function public.handle_new_user(), public.protect_venue_admin_columns(), public.promote_to_owner()
  from public, anon, authenticated;
-- is_admin() and owns_venue(uuid) stay executable: RLS policies call them as the signed-in user, and they only return a boolean about the caller.

-- ---------- venues for a match, by city (D15, D18) ----------
create function public.venues_for_match(p_match text, p_city text default null)
returns table (venue_id uuid, name text, address text, city text, phone text, website text,
               is_demo boolean, featured boolean, sound_on boolean, special text, notes text)
language sql stable security invoker set search_path = '' as $$
  select v.id, v.name, v.address, v.city, v.phone, v.website, v.is_demo,
         (v.is_featured and (v.featured_until is null or v.featured_until > now())),
         vm.sound_on, vm.special, vm.notes
    from public.venue_matches vm
    join public.venues v on v.id = vm.venue_id
   where vm.match_id = p_match
     and v.status = 'approved'
     and (p_city is null or v.city = p_city)
   order by 8 desc, 2 asc;    -- featured first, then by name
$$;

-- The city picker: cities that have at least one approved venue.
create function public.venue_cities()
returns table (city text)
language sql stable security invoker set search_path = '' as $$
  select distinct v.city from public.venues v where v.status = 'approved' order by 1;
$$;
