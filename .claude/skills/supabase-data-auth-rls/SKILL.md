---
name: supabase-data-auth-rls
description: WatchParty's Supabase layer. Postgres schema and migrations (profiles, matches, venues, venue_matches, agent tables), PostGIS near-me query, Supabase Auth, fan/owner/admin roles, row level security, protected admin-only columns, admin RPCs and RLS tests. Use for any database, auth or permission work.
---

# Supabase data, auth and RLS (full SQL: `docs/03-data-model-and-rls.md`, verified on Postgres 16 + PostGIS)

## Tables
- `profiles(id → auth.users, role app_role ['fan','owner','admin'], display_name)`. Created by a trigger on sign-up (role `fan`).
- `matches(id text = idEvent or 'manual-<uuid>', source, league, teams, badges, kickoff_utc timestamptz, status, postponed, stadium)`. Written by the service role and admins.
- `venues(id, owner_id, name, address, city, location geography(point,4326), phone, website, photo_url, sound_default, is_demo, status ['pending','approved','hidden'], is_featured, featured_until)`.
- `venue_matches(venue_id, match_id, sound_on, special ≤280, notes ≤500, unique(venue_id, match_id))`.
- Agent Console: `agent_jobs`, `agent_job_events`, `agent_proposals` (admin read, service-role write). Add `agent_usage` counters and a monthly deploy counter (D3).

## RLS rules
- RLS is **on for every public table**. Use `(select auth.uid())`, always add a `to authenticated` / `to anon` clause, and **never** write `or auth.uid() is null`.
- Role checks use `security definer` helpers with `set search_path = ''`: `is_admin()`, `owns_venue(v)`.
- The public reads approved venues and their listings. Owners see and edit **only their own** rows. Admins do everything.
- **Protected columns:** the trigger `protect_venue_admin_columns` lets only an admin or the service role change `status`, `is_featured`, `featured_until`, `owner_id`, and forces `pending`/not-featured on insert. `profiles.role` is not updatable by `authenticated` (column grant on `display_name` only).
- Admin actions go through RPCs: `admin_set_featured(venue, bool, until)`, `admin_set_role(user, role)`.
- `venues_for_match(match, lat, lng, radius_m)` is `security invoker` and returns featured-first, then nearest. PostGIS lives in the `extensions` schema.

## Keys
- The publishable (anon) key goes to the browser.
- The **service-role key bypasses RLS**: Netlify Functions only (match refresh, agent tables). Never in client code or public env vars.

## Auth
- Email magic link or password. Sessions persist in the PWA.
- In functions, verify the bearer JWT with `supabaseAdmin.auth.getUser(jwt)`, then read `profiles.role`.
- MFA is future work (D5).
- First admin: one manual `update profiles set role='admin'` in the SQL editor.

## Migrations and tests
- One SQL file per change in `supabase/migrations/NNNN_name.sql`. Never edit an applied migration.
- Demo seed (D9) goes in `supabase/seed.sql`: names end with " (Demo)" and `is_demo = true`.
- Test every cell of the role matrix (doc 03) with pgTAP (`supabase test db`). Start from `docs/scripts/rls-smoke.sql` + `docs/scripts/supabase-auth-stub.sql`.
- Note: agents cannot commit `supabase/**` through the Agent Console (allow-list). Schema changes are applied by a human.
