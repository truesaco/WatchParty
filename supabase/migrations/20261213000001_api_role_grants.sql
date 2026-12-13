-- Table privileges for the API roles (anon, authenticated, service_role).
--
-- Why: this Supabase project does not grant table privileges to the API roles by default
-- (pg_default_acl for postgres gives anon/authenticated/service_role only Dxtm). The earlier
-- migrations assumed the classic defaults, so every Data API call was refused: /api/matches got
-- 401 (anon) and deploy-succeeded got 403 (service_role). RLS policies were already correct.
--
-- Least privilege: each role gets exactly the commands its RLS policies allow. RLS still filters rows.

-- Server (Netlify Functions with the service-role key; bypasses RLS).
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Public (publishable key, signed out): read matches and approved venues and their listings.
grant select on public.matches, public.venues, public.venue_matches to anon;

-- Signed-in users. Rows are limited by RLS (own profile, own venues, admin-only agent tables).
grant select on public.profiles, public.matches, public.venues, public.venue_matches,
                public.agent_jobs, public.agent_job_events, public.agent_proposals, public.agent_audit,
                public.deploy_log, public.deploy_budget
  to authenticated;
grant insert, update, delete on public.matches, public.venues, public.venue_matches to authenticated;
-- Users may change only their display name (role changes go through admin_set_role).
grant update (display_name) on public.profiles to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- agent_usage stays service-role only (RLS on, no policy).
