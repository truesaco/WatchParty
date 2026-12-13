# 03 — Data model, roles and row level security (Supabase)

Sources: Supabase docs on Auth, [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security), [RLS performance](https://supabase.com/docs/guides/database/postgres/row-level-security-performance) and [Column Level Security](https://supabase.com/docs/guides/database/postgres/column-level-security).

**Status (verified 2026-12-12):** the first two migration files in `supabase/migrations/` were applied with `ON_ERROR_STOP=1` to plain Postgres 16 (no PostGIS, decisions D18/D25), on top of a stub of Supabase's `auth` schema ([scripts/supabase-auth-stub.sql](scripts/supabase-auth-stub.sql)). Then [scripts/rls-smoke.sql](scripts/rls-smoke.sql) checked the matrix at the bottom of this page and gave exactly the 18 expected errors listed in its header (re-verified 2026-12-13 with migration 3; its admin steps now send a Google-shaped JWT): an owner cannot self-feature, approve or change their role; a fan reads only their own profile, can change `display_name` but not `role`; an admin reads all profiles and cannot grant admin through the RPC; a Google-shaped sign-up gets a `fan` profile named from `full_name`; a `role` in metadata is ignored; another owner sees 0 rows; anon cannot write matches or call admin RPCs; anon gets the approved, featured venue from `venues_for_match` for its city and nothing for another city. The same script checks the Agent Console tables in doc 06 §7. [`tests/rls/admin-d23-d24.sql`](../tests/rls/admin-d23-d24.sql) is assert-based (0 expected errors) and covers D23 and D24: `is_admin()` for password-only, Google and malformed `amr`, owner and fan limits, manual matches, `deploys_this_month()`, `admin_deploy_status()`, and an audit that every admin policy and RPC goes through `is_admin()`. Run all of it with `bash tests/rls/run.sh`. Re-run it against a real Supabase project (`supabase start`, `supabase test db`) before launch. **To verify there:** that the real `auth.users` insert trigger fires for Google sign-ups with `full_name` in `raw_user_meta_data`.

## Principles taken from the Supabase docs

- RLS must be **enabled on every table in the `public` schema**. Tables without it are readable and writable by anyone with the publishable (anon) key, and that key ships to the browser.
- Write `(select auth.uid())`, not bare `auth.uid()`, in policies. Postgres then evaluates it once per query instead of once per row.
- Always add a `to authenticated` or `to anon` clause, so a policy does not apply to roles it was not meant for.
- **Never** write `… or auth.uid() is null`. It exposes every row to anonymous requests.
- An owner policy on `UPDATE` lets the owner change **every** column. Protect sensitive columns (`is_featured`, `status`, `owner_id`, `role`) with column privileges or a trigger.
- Keep roles in a table (`profiles.role`) and check them with a `security definer` function, to avoid recursive policies. Do **not** trust `user_metadata` for roles, because users can edit their own metadata.
- Add indexes on columns used in policies (`owner_id`, `venue_id`).

## Entities

```
auth.users (Supabase)
   │ 1:1
profiles(id, role, display_name)          role ∈ fan | owner | admin
   │ 1:n (owner_id)
venues(id, owner_id, name, address, city, sound_default, is_featured, featured_until, status …)
   │ 1:n
venue_matches(venue_id, match_id, sound_on, special, notes)   ← "this bar shows this match"
   │ n:1
matches(id = 'tsdb:<idEvent>' | 'manual-<uuid>', league, teams, kickoff_utc, status, source)
```

Optional later: `favorites(user_id, team_id)` and `featured_payments(venue_id, amount, paid_at, by_admin)`.

## Schema: the migration files are the source of truth

The SQL lives in `supabase/migrations/` and is **not** copied into this page, so the two cannot drift apart. Apply the files by hand, in order (agents cannot push `supabase/**`):

| File | What it holds |
|---|---|
| `supabase/migrations/20261212000000_auth_profiles_roles.sql` | `app_role` enum, `profiles` and the sign-up trigger, `matches`, `venues` (with the D21 website check), `venue_matches`, all RLS policies, `is_admin()` / `owns_venue()`, `protect_venue_admin_columns`, `promote_to_owner`, `admin_set_featured`, `admin_set_role` (D21), `venues_for_match`, `venue_cities` |
| `supabase/migrations/20261212000001_agent_console.sql` | Agent Console tables, `agent_audit`, `agent_usage` + `bump_usage()`, `deploy_log`, `deploy_budget`, `deploys_this_month()`, `admin_set_credits_over_80()` (doc 06 §7, D16) |
| `supabase/migrations/20261213000000_admin_google_deploy_count.sql` | `is_admin()` now also needs a Google session (D23), `admin_add_match`, `matches.id`/`source` check, D24 deploy count (`deploys_this_month()` = larger of deploy log and committed approvals, `agent_proposals.committed_at`, `deploy_budget.deploy_log_verified`, `admin_set_deploy_log_verified`, `deploy_status`, `admin_deploy_status`), `updated_at` fix in the venue trigger |
| `supabase/manual/promote-admin.sql` | Run by hand in the SQL editor: promote an admin by email (lists the user's login identities first, refuses without a Google identity (D23), refuses until you confirm a password identity, ends with `rollback;` by default, commented demote). The **only** way to add or remove an admin (D21) |
| `supabase/manual/seed-demo-venues.sql` | Run by hand (ends with `rollback;` until you switch it to `commit;`): seven "(Demo)" venues in five cities, two Featured, listed on the next upcoming matches (D9) |
| `supabase/config.toml`, `supabase/templates/recovery.html` | Local `supabase start` stack only (site URL, exact redirect URLs, password length 12, confirmations off, Google block with `env()` placeholders, recovery email with the `token_hash` link) |
| `tests/rls/run.sh` | Runs every SQL suite below on a throwaway Postgres 16 and checks the expected error counts |

Never edit an applied migration: add a new file. No extensions are needed (no PostGIS, D25). Migration `20261213000002_venue_coordinates.sql` adds `venues.latitude` and `venues.longitude`.

### Auth and roles (D22)

Supabase Auth with **email + password** (sign up, log in, log out, forgot/reset) and **Continue with Google**. There is no invite and email confirmation is off in v1. Magic link is not used.

- **Sign-up trigger.** `on_auth_user_created` (after insert on `auth.users`) calls `handle_new_user()`, which inserts a `profiles` row with role **`fan`**. It works for password and Google sign-ups alike:
  - `display_name` = `raw_user_meta_data->>'full_name'`, else `->>'name'`, else the email prefix (the text before `@`), trimmed, at most 80 characters.
  - The role is hard-coded to `fan`. `raw_user_meta_data` is editable by the user and `raw_app_meta_data` is provider data, so **neither is ever read for a role**.
- **fan -> owner.** A fan becomes `owner` by creating a venue (`promote_to_owner` trigger). The venue starts `pending` and the owner can edit only their own venue and its listings.
- **Admin (D23).** `is_admin()` is true only when `profiles.role = 'admin'` **and** the JWT's `amr` claim has an entry with `method = 'oauth'` (a Continue with Google session). A password session of an admin account is a non-admin everywhere in the database. Only the admin sets Featured (`admin_set_featured`), adds manual matches (D8, `matches: admin write`) and uses the Agents page. Admins are created and removed **only in the SQL editor** with `supabase/manual/promote-admin.sql`. `admin_set_role` refuses to grant, change or remove `admin` (D21); it moves users between `fan` and `owner` only.
- **Profiles.** You read your own row (admin reads all). `authenticated` has `update` on `display_name` only, so nobody can change a role through the API. There are no insert or delete policies on `profiles`, the insert and delete privileges are revoked from `anon` and `authenticated` (so those attempts fail with `permission denied for table profiles`), and `anon` sees none.

```sql
-- excerpt of handle_new_user() (full text in the migration)
insert into public.profiles (id, role, display_name)
values (new.id, 'fan', left(coalesce(
  nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
  nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
  nullif(btrim(split_part(coalesce(new.email, ''), '@', 1)), '')), 80));

-- excerpt: users can edit their display name, never their role
revoke update on public.profiles from authenticated;
grant  update (display_name) on public.profiles to authenticated;
-- and nobody inserts or deletes profiles through the API (the sign-up trigger inserts as the table owner)
revoke insert, delete on public.profiles from anon, authenticated;
```

### Row level security in short

RLS is enabled on every table. Each policy has a `to anon` / `to authenticated` clause and uses `(select auth.uid())`.

| Table | Policies |
|---|---|
| `profiles` | read own or admin reads all; update own row (column grant limits it to `display_name`) |
| `matches` | public read; admin write (the server writes with the service role) |
| `venues` | public reads `approved`; owner reads, inserts, updates and deletes own; admin all |
| `venue_matches` | public reads listings of approved venues; owner manages listings of own venues (`owns_venue`); admin all |

**Protected columns.** An owner policy on `UPDATE` would let owners change every column, and admins use the same `authenticated` Postgres role, so column grants cannot tell them apart. The `venues_protect` trigger (`protect_venue_admin_columns`) lets only an admin or the service role change `status`, `is_featured`, `featured_until` and `owner_id`. On insert by anyone else it forces `pending`, not featured. Violations raise `42501`. The `website` column must match `^https?://...` (D21: no `javascript:` links).

**Admin RPCs** (`security definer`, `set search_path = ''`, first line checks `is_admin()`, errcode `42501` `forbidden`): `admin_set_featured(p_venue, p_featured, p_until)`, `admin_set_role(p_user, p_role)`, `admin_set_credits_over_80(p_over)`, `admin_add_match(p_league_name, p_home_team, p_away_team, p_kickoff_utc, p_league_id, p_stadium)` (returns the new id `manual-<uuid>`), `admin_set_deploy_log_verified(p_verified)` and `admin_deploy_status()` (returns `{used, limit, stop_at, source, credits_over_80}`). Approving or hiding a venue is a plain `update venues set status = ...` (policy `venues: admin all`, trigger lets admins through). Postgres grants `execute` to `public` by default, and Supabase's default privileges also grant it to `anon` directly, so the migration revokes from `public, anon` and grants back to `authenticated`; an anonymous call fails with `permission denied for function`, before the function body runs. The trigger functions (`handle_new_user`, `protect_venue_admin_columns`, `promote_to_owner`) and the agent-console helpers are revoked the same way (see the migrations).

```sql
revoke execute on function public.admin_set_featured(uuid, boolean, timestamptz), public.admin_set_role(uuid, public.app_role) from public, anon;
grant  execute on function public.admin_set_featured(uuid, boolean, timestamptz), public.admin_set_role(uuid, public.app_role) to authenticated;
```

### "Venues showing this match", filtered by city (D15, D25)

`venues_for_match(p_match text, p_city text default null)` and `venue_cities()` are `security invoker`, so RLS still applies to the caller. Order: featured first (`is_featured` and `featured_until` null or in the future), then by name; with "Near me" the browser re-sorts by distance (D25). Columns, in order: `venue_id, name, address, city, phone, website, is_demo, featured, sound_on, special, notes, latitude, longitude`. The browser calls them directly with the publishable key (D15, no Netlify Function):

```js
supabase.rpc('venues_for_match', { p_match: id, p_city: city ?? null })   // null = all cities
supabase.rpc('venue_cities')
```

Owners type the city when they create a venue. The form offers the cities already in use, so "Miami" and "miami" do not both appear. `venues.latitude` / `venues.longitude` are nullable `double precision` (range checks; both set or both null; no PostGIS). Owners set them on their own venue (geocoded once through a function, or typed by hand, D25); they are not admin-only columns, so the trigger does not touch them.

## Demo venues (decision D9)

Seed data for demos uses **made-up names labeled Demo**, never real businesses. Run `supabase/manual/seed-demo-venues.sql` by hand in the SQL editor. It looks up the owner by a placeholder email (`you@example.com`, replace it only in the editor, never commit a real one). It disables the `venues_protect` trigger inside a transaction, because the SQL editor is neither an admin nor the service role and the trigger would otherwise force `pending`.

The UI shows a **Demo** badge when `is_demo` is true. Before public launch, run `update public.venues set status = 'hidden' where is_demo;`.

## Directions links (no API key)

The destination is the URL-encoded address text, `encodeURIComponent(`${address}, ${city}, FL`)` (D25):

- Google Maps (works everywhere): `https://www.google.com/maps/dir/?api=1&destination=<encoded address>`
- Apple Maps (on iOS): `https://maps.apple.com/?daddr=<encoded address>`

Detect iOS with feature checks or the user agent. Always show the address as text too.

## What each role can do (acceptance matrix for RLS tests, doc 07)

| Action | anon | fan | owner (own venue) | owner (other venue) | admin |
|---|---|---|---|---|---|
| Read matches | ✅ | ✅ | ✅ | ✅ | ✅ |
| Write matches | ❌ | ❌ | ❌ | ❌ | ✅ |
| Read approved venues and listings (`venues_for_match`, `venue_cities`) | ✅ | ✅ | ✅ | ✅ | ✅ |
| Read pending or hidden venue | ❌ | ❌ | ✅ | ❌ | ✅ |
| Create venue | ❌ | ✅ (becomes owner, status forced to `pending`) | ✅ | — | ✅ |
| Edit venue name, address… | ❌ | ❌ | ✅ | ❌ | ✅ |
| Set `is_featured` / `status` | ❌ | ❌ | ❌ (exception) | ❌ | ✅ (RPC) |
| Add or edit a listing (`venue_matches`) | ❌ | ❌ | ✅ | ❌ | ✅ |
| Read own profile | ❌ | ✅ | ✅ | ✅ | ✅ (and everyone's) |
| Read another user's profile | ❌ | ❌ | ❌ | ❌ | ✅ |
| Change own `display_name` | ❌ | ✅ | ✅ | ✅ | ✅ |
| Change own `role` | ❌ | ❌ | ❌ | ❌ | ❌ (admins are made only in the SQL editor, D21) |
| Set another user's role to `fan` / `owner` | ❌ | ❌ | ❌ | ❌ | ✅ (`admin_set_role`; never `admin`) |

## Keys

- **Publishable (anon) key**: safe in the browser. Everything it can do is limited by the policies above.
- **Service role / secret key**: bypasses RLS. Use it only in Netlify Functions (match refresh, admin jobs). Never in client code, never in a `VITE_`/`PUBLIC_` variable.

### Admin needs a Google session (D23, F7): built in migration 3

Admin actions (approve a venue, `admin_set_featured`, add a match by hand) call Supabase directly from the browser, so the Google-only rule holds in the database, not only in `requireAdmin`. `is_admin()` (`security definer`, `stable`, `search_path = ''`) reads `auth.jwt() -> 'amr'` (an array of `{method, timestamp}`) and needs one entry with `method = 'oauth'`. A missing, null or malformed `amr` means "not Google" (fail closed). The role itself still comes only from `profiles`. Every admin policy and RPC calls `is_admin()`, and the test suite fails if a policy or function decides "admin" some other way. `promote-admin.sql` refuses a user without a `google` identity. The auth stub's `auth.jwt()`, `auth.uid()` and `auth.role()` read `request.jwt.claims` like Supabase.

**To verify in the real project** (not possible locally): that a Google session's token really carries `amr` with `method: "oauth"`, that it survives a token refresh and a page reload, and that a password sign-in of the same account gets `method: "password"` only. Until checked, an admin who cannot reach admin pages should sign out and use Continue with Google again.

### Matches: ids and manual matches (D8)

`matches.id` is `tsdb:<idEvent>` for TheSportsDB rows (the refresh only upserts ids that start with `tsdb:`) and `manual-<uuid>` for rows an admin adds (`source = 'manual'`). A check constraint (`matches_manual_id_check`) requires every `source = 'manual'` row to have a `manual-` id. Use `admin_add_match(...)` from the UI: it builds the id, validates the text and needs a Google admin session. Pass the same `league_id` the refresh uses (for example `'4328'` for the EPL) so the manual match groups with the league on the home page.

### Deploy count (D24)

`deploys_this_month()` (service role only) returns the larger of this Eastern month's `deploy_log` rows with `context = 'production'` and `agent_proposals` with `status = 'committed'` (using `committed_at`, stamped by a trigger, else `created_at`). `deploy_budget.deploy_log_verified` is set by an admin (`admin_set_deploy_log_verified(true)`) once a real production deploy has written a `deploy_log` row; it counts as true if **any** month's row is true, so it survives the month change. Two status functions return `{used, limit: 10, stop_at: 8, source: 'deploy_log' | 'approvals', credits_over_80}`: `deploy_status()` for Netlify Functions (service role only, no caller check) and `admin_deploy_status()` for the browser (Google admin only).
