-- WatchParty migration 3: admin needs a Google session (D23), deploy count with approvals fallback (D24),
-- admin flows for the v1 screens (manual match, deploy status). Requires migrations 20261212000000 and ...0001.
-- Apply by hand after the security review; agents cannot push supabase/**. Do not edit after it is applied.
-- Tested on plain Postgres 16 with docs/scripts/supabase-auth-stub.sql + tests/rls/run.sh.

-- ---------- 1. D23: is_admin() requires a Google (OAuth) session ----------
-- Every admin policy and admin RPC calls is_admin(), so changing it here covers all of them
-- (venues/matches/venue_matches "admin all/write", profiles and agent_* "admin read", the protect trigger,
-- admin_set_featured, admin_set_role, admin_set_credits_over_80 and the functions added below).
-- Supabase puts the sign-in methods in the JWT as `amr`: an array of {method, timestamp}. Google = 'oauth',
-- password = 'password'. The role still comes from profiles (never from the token); the token only proves HOW
-- this session signed in. A missing, null or malformed amr claim means "not Google" (fail closed).
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                  where id = (select auth.uid()) and role = 'admin')
     and exists (select 1
                   from jsonb_array_elements(
                          case when jsonb_typeof((select auth.jwt()) -> 'amr') = 'array'
                               then (select auth.jwt()) -> 'amr' else '[]'::jsonb end) as a
                  where jsonb_typeof(a) = 'object' and a ->> 'method' = 'oauth');
$$;

-- Small fix: admin and service-role updates did not bump venues.updated_at. Same rules as before otherwise.
create or replace function public.protect_venue_admin_columns() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_admin() or (select auth.role()) = 'service_role' then
    if tg_op = 'UPDATE' then new.updated_at := now(); end if;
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

-- ---------- 2. Matches: ids and manual matches (D8) ----------
-- TheSportsDB rows have id 'tsdb:<idEvent>' (the refresh only upserts ids that start with 'tsdb:').
-- Hand-added rows have source 'manual' and id 'manual-<uuid>', so the refresh never touches them.
comment on column public.matches.id is
  'tsdb:<idEvent> for TheSportsDB rows (the refresh only upserts ids starting with tsdb:), manual-<uuid> for rows added by an admin (source = manual)';
alter table public.matches add constraint matches_manual_id_check
  check (source <> 'manual' or id like 'manual-%');

create function public.admin_add_match(
  p_league_name text, p_home_team text, p_away_team text, p_kickoff_utc timestamptz,
  p_league_id text default null, p_stadium text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare v_id text := 'manual-' || gen_random_uuid()::text;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_kickoff_utc is null
     or coalesce(btrim(p_league_name), '') = '' or char_length(p_league_name) > 80
     or coalesce(btrim(p_home_team), '') = ''   or char_length(p_home_team) > 80
     or coalesce(btrim(p_away_team), '') = ''   or char_length(p_away_team) > 80
     or char_length(coalesce(p_league_id, '')) > 40 or char_length(coalesce(p_stadium, '')) > 120 then
    raise exception 'invalid match' using errcode = '22023';
  end if;
  insert into public.matches (id, source, league_id, league_name, home_team, away_team, kickoff_utc, stadium)
  values (v_id, 'manual', nullif(btrim(p_league_id), ''), btrim(p_league_name), btrim(p_home_team),
          btrim(p_away_team), p_kickoff_utc, nullif(btrim(p_stadium), ''));
  return v_id;
end $$;

-- ---------- 3. D24: deploy count = greatest(deploy_log, committed approvals) ----------
-- agent_proposals had no "committed at": add it, stamped by a trigger so agent-approve cannot forget it.
alter table public.agent_proposals add column committed_at timestamptz;
update public.agent_proposals set committed_at = created_at where status = 'committed' and committed_at is null;

create function public.agent_proposals_stamp_committed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Always stamp the server time on the change to committed; afterwards keep the first stamp (security review #4).
  if new.status = 'committed' then
    if tg_op = 'UPDATE' and old.status = 'committed' then new.committed_at := old.committed_at;
    else new.committed_at := now(); end if;
  end if;
  return new;
end $$;
create trigger agent_proposals_committed before insert or update on public.agent_proposals
  for each row execute function public.agent_proposals_stamp_committed();

-- Same signature and grants as before (service role only): now the larger of the two counts, Eastern month.
create or replace function public.deploys_this_month() returns int
language sql stable security definer set search_path = '' as $$
  with m as (select (date_trunc('month', now() at time zone 'America/New_York') at time zone 'America/New_York') as start)
  select greatest(
    (select count(*) from public.deploy_log d, m
      where d.context = 'production' and d.created_at >= m.start),
    (select count(*) from public.agent_proposals p, m
      where p.status = 'committed' and coalesce(p.committed_at, p.created_at) >= m.start)
  )::int;
$$;

-- "The deploy log has been seen to work" flag (admin sets it after a real production deploy wrote a row).
alter table public.deploy_budget add column deploy_log_verified boolean not null default false;

-- true: record it on this month's row. false: clear it on every row. (deploy_status() reads "any row is true",
-- so the flag survives the month change, when a new default-false row appears.)
create function public.admin_set_deploy_log_verified(p_verified boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_verified then
    insert into public.deploy_budget (month, deploy_log_verified, set_by)
    values (date_trunc('month', now() at time zone 'America/New_York')::date, true, (select auth.uid()))
    on conflict (month) do update set deploy_log_verified = true, set_by = excluded.set_by, updated_at = now();
  else
    update public.deploy_budget set deploy_log_verified = false, set_by = (select auth.uid()), updated_at = now()
     where deploy_log_verified;
  end if;
end $$;

-- Status for the console. deploy_status() has NO caller check: service role only (agent-list, agent-approve).
-- admin_deploy_status() is the browser-safe wrapper: Google-session admins only.
create function public.deploy_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'used', public.deploys_this_month(),
    'limit', 10,
    'stop_at', 8,
    'source', case when exists (select 1 from public.deploy_budget where deploy_log_verified)
                   then 'deploy_log' else 'approvals' end,
    'credits_over_80', coalesce((select b.credits_over_80 from public.deploy_budget b
                                  where b.month = date_trunc('month', now() at time zone 'America/New_York')::date), false));
$$;
create function public.admin_deploy_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return public.deploy_status();
end $$;

-- ---------- grants ----------
revoke execute on function public.admin_add_match(text, text, text, timestamptz, text, text),
                           public.admin_set_deploy_log_verified(boolean),
                           public.admin_deploy_status() from public, anon;
grant  execute on function public.admin_add_match(text, text, text, timestamptz, text, text),
                           public.admin_set_deploy_log_verified(boolean),
                           public.admin_deploy_status() to authenticated;
revoke execute on function public.deploy_status(), public.agent_proposals_stamp_committed()
  from public, anon, authenticated;
-- (the service role keeps EXECUTE through Supabase's default privileges)
