---
name: supabase-data-auth-rls
description: WatchParty's Supabase layer. Postgres schema and migrations (profiles, matches, venues, venue_matches, agent tables), city-filtered venue query with venue coordinates (no PostGIS, D25), Supabase Auth, fan/owner/admin roles, row level security, protected admin-only columns, admin RPCs and RLS tests. Use for any database, auth or permission work.
---

# Supabase data, auth and RLS (full SQL: `docs/03-data-model-and-rls.md`, verified on plain Postgres 16)

## Tables
- `profiles(id → auth.users, role app_role ['fan','owner','admin'], display_name)`. Created by a trigger on sign-up (role `fan`).
- `matches(id text = idEvent or 'manual-<uuid>', source, league, teams, badges, kickoff_utc timestamptz, status, postponed, stadium)`. Written by the service role and admins.
- `venues(id, owner_id, name, address, city (the fan's filter), latitude/longitude (nullable double precision, both or neither, D25), phone, website, photo_url, sound_default, is_demo, status ['pending','approved','hidden'], is_featured, featured_until)`.
- `venue_matches(venue_id, match_id, sound_on, special ≤280, notes ≤500, unique(venue_id, match_id))`.
- Agent Console (doc 06 §7): `agent_jobs`, `agent_job_events`, `agent_proposals`, `agent_audit` (admin read, service-role write), `agent_usage` + `bump_usage()` (service role only), `deploy_log` + `deploys_this_month()` and `deploy_budget` + `admin_set_credits_over_80()` (D16).

## RLS rules
- RLS is **on for every public table**. Use `(select auth.uid())`, always add a `to authenticated` / `to anon` clause, and **never** write `or auth.uid() is null`.
- Role checks use `security definer` helpers with `set search_path = ''`: `is_admin()`, `owns_venue(v)`.
- The public reads approved venues and their listings. Owners see and edit **only their own** rows. Admins do everything.
- **Protected columns:** the trigger `protect_venue_admin_columns` lets only an admin or the service role change `status`, `is_featured`, `featured_until`, `owner_id`, and forces `pending`/not-featured on insert. `profiles.role` is not updatable by `authenticated` (column grant on `display_name` only).
- Admin actions go through RPCs: `admin_set_featured(venue, bool, until)`, `admin_set_role(user, role)`.
- `venues_for_match(p_match, p_city default null)` and `venue_cities()` are `security invoker`. The browser calls them directly (D15). Order: featured first, then by name (the browser re-sorts by distance after a Near me tap). Returns `latitude, longitude` as the last two columns. No PostGIS (D25).

## Keys
- The publishable (anon) key goes to the browser.
- The **service-role key bypasses RLS**: Netlify Functions only (match refresh, `deploy-succeeded`, `requireAdmin`, agent tables). Never in client code or public env vars.

## Auth
- Email + password (sign up, log in, log out, forgot/reset) and Continue with Google (`signInWithOAuth({ provider: 'google' })`), D22. No magic link, no invite, email confirmation off in v1. Sessions persist in the PWA.
- The sign-up trigger always creates a `fan` profile (`display_name` from `full_name`/`name`, else the email prefix). Never read a role from `raw_user_meta_data` / `user_metadata`.
- In functions, verify the bearer JWT with `supabaseAdmin.auth.getUser(jwt)`, then read `profiles.role`.
- MFA is future work (D5).
- Admins only via `supabase/manual/promote-admin.sql` in the SQL editor (D21). `admin_set_role` never grants admin. Never commit a real email.

## Migrations and tests
- One SQL file per change in `supabase/migrations/YYYYMMDDHHMMSS_name.sql`. Never edit an applied migration.
- Demo seed (D9) is `supabase/manual/seed-demo-venues.sql`, run by hand: names end with " (Demo)" and `is_demo = true`. Migrations are named `YYYYMMDDHHMMSS_name.sql`.
- Test every cell of the role matrix (doc 03) with pgTAP (`supabase test db`). Start from `docs/scripts/rls-smoke.sql` + `docs/scripts/supabase-auth-stub.sql`. Run them in the development session before pushing (no GitHub Actions CI in v1, D17).
- Note: agents cannot commit `supabase/**` through the Agent Console (allow-list). Schema changes are applied by a human.
