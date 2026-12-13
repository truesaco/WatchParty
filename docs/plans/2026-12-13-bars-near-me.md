# 2026-12-13 — "Bars near me" (replaces D18)

Owner of the plan: Marco (orchestrator). Approved by the project lead (new decision replaces D18).
Deploy cost: **1 production deploy** (one batched commit to `main`, pushed by the main session).
Live Supabase: the main session applies the migration after the RLS suite is green. No expert touches it.

Status: **briefs ready, not started.** The orchestrator run had no Agent tool (it was launched as a
subagent, and subagents cannot start subagents), so the main session must start each expert below,
one at a time, in this order, pasting the brief and the previous hand-off note.

## Findings from intake (pass to every expert)
1. `scripts/write-csp.mjs:52` emits `Permissions-Policy: geolocation=(), camera=(), microphone=()`.
   With `geolocation=()` the browser blocks the API entirely, so "Near me" cannot work. It must become
   `geolocation=(self)`. This is a Permissions-Policy change, **not** a CSP change (CSP stays as is:
   Nominatim is called only server-side). Also update `tests/unit/write-csp.test.ts:51` and
   `docs/05-architecture.md:164`.
2. `tests/e2e/fan.spec.ts:8-12` asserts the app never calls `getCurrentPosition`. Keep the spirit:
   no call **on page load**; the call happens only after tapping "Near me".
3. `venues_for_match` (`supabase/migrations/20261212000000_auth_profiles_roles.sql:232`) changes its
   return table, so `create or replace` is not enough: `drop function` + `create function`, then
   re-apply exactly the same grants/revokes it has today (check `20261213000001_api_role_grants.sql`
   and the base migration) and keep `security invoker`, `stable`, `set search_path = ''`, args and order.
4. Demo venues: `supabase/manual/seed-demo-venues.sql:47-53` (7 rows: 2 Miami, Fort Lauderdale,
   Hollywood, Boca Raton, 2 Doral; addresses are intersections). Seed is checked by `tests/rls/seed-demo.sql`.
5. Admin-only venue columns are guarded by trigger `protect_venue_admin_columns()`
   (latest version in `20261213000000_admin_google_deploy_count.sql:25`). Owners must be able to set
   `latitude`/`longitude` on their own venue; nothing else may loosen.
6. Function helpers: `netlify/functions/_shared/auth.ts` (`requireUser`, `guarded`, `json`, `deny`,
   `NO_STORE`), `_shared/ratelimit.ts` (quota kinds `chat|job|approve` only today). Function tests:
   `tests/functions/` (`fakes.ts`), `tests/unit/`.
7. Docs that say "no geolocation in v1 / D18": CLAUDE.md, `docs/01,03,04,05,07,09`, `docs/README.md`,
   `docs/expert-roster.md`, `docs/adr/0001-venues-read-direct-rpc.md`, skills
   (`watchparty-project-context`, `apple-hig-liquid-glass-design`, `pwa-frontend`, `supabase-data-auth-rls`,
   `accessibility-and-localization`, `quality-gates-testing`, `venue-marketplace-product`,
   `security-guardrails`), agents `pwa-engineer.md`, `supabase-engineer.md`, and the D18 "future
   improvement" line in `docs/decisions.md`. Find them with
   `grep -rln "geolocation\|D18" --include=*.md . | grep -v node_modules`.

## Tasks (sequential, by the lead's instruction)

### T1 — supabase-engineer (Rafa)
Goal: decision + schema for "Bars near me".
- `docs/decisions.md`: mark D18 "Superseded by D25" (keep its text), add **D25 — Bars near me (2026-12-13)**
  with the six points of the request (tap-only permission; haversine in the browser; location never
  sent, stored, logged or put in URLs or localStorage; friendly fallback to the city filter;
  `latitude`/`longitude` plain double precision with range checks, no PostGIS; owner geocoding once
  via Nominatim in a Netlify Function with 1 req/s, generic User-Agent, ODbL attribution, manual
  lat/lng fallback; `Permissions-Policy: geolocation=(self)`; Featured first is kept only when no
  location is used — see below). Update the Future improvements line. Fix every doc/skill/agent in
  finding 7 and CLAUDE.md's D18 line.
- Ordering decision to record: with location, sort **by distance** (venues without coordinates last,
  then by name); Featured keeps its badge. Without location, unchanged (Featured first, then name).
  (Recommendation from Marco; the request says "sort by distance".)
- Migration `supabase/migrations/20261213000002_venue_coordinates.sql`: add nullable `latitude double
  precision check (latitude between -90 and 90)`, `longitude ... between -180 and 180`, plus a
  check that both are null or both set; drop+recreate `venues_for_match` returning `latitude, longitude`
  at the end (finding 3); idempotent `update ... where is_demo and name = '<name> (Demo)'` for the 7
  demo venues with plausible coordinates of their intersections (no-op if absent). Owners can update
  the columns on their own venues via existing RLS; confirm the trigger does not block them.
- Update `supabase/manual/seed-demo-venues.sql` (coordinates in the insert, still idempotent),
  `tests/rls/seed-demo.sql` (all 7 demo rows have coordinates; RPC returns them),
  `docs/scripts/rls-smoke.sql` / `tests/rls/admin-d23-d24.sql` (owner sets own coords OK, other
  owner's venue denied, out-of-range rejected, anon cannot write), keeping `run.sh` expected counts
  consistent. `docs/03-data-model-and-rls.md` updated.
- Acceptance: `bash tests/rls/run.sh` all PASS. No live Supabase call. No commit.
- May touch: `docs/**` (incl. decisions.md, approved), `CLAUDE.md`, `.claude/skills/**`,
  `.claude/agents/*.md` (only the D18 lines), `supabase/**`, `tests/rls/**`.

### T2 — frontend-engineer (Maya)
Input: Rafa's hand-off (column names, RPC return shape, D25 text).
- `src/lib/geo.ts`: `haversineMiles`, `formatMiles` ("2.3 mi"), and a small `getPosition()` adapter
  (timeout ~10 s, `maximumAge` OK, no `watchPosition`); unit tests in `tests/unit/geo.test.ts`.
- Match page (`src/routes/match.tsx`, `src/components/VenueCard.tsx`): "Near me" button beside the
  city filter (≥ 44 px, `aria-pressed`, live-region announcement); permission asked only on tap;
  granted → sort by distance and show miles on each card; denied/unavailable/timeout/error → keep the
  city filter and show a short friendly message. Position held in component state only (never
  localStorage, URL, logs, Supabase, analytics).
- `scripts/write-csp.mjs` → `geolocation=(self)` + `tests/unit/write-csp.test.ts` (finding 1). No CSP change.
- Function `netlify/functions/geocode.mts` (POST, `guarded` + `requireUser`, role owner or admin
  else 403, `no-store`): body `{address, city}` validated (strings, trimmed, length caps e.g. 200/80,
  JSON body size cap, 400 on bad input); calls
  `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=us&q=<address, city, FL>`
  with `User-Agent: WatchParty/1.0 (+<site URL from env URL>)`, no email; ≥ 1 s spacing across calls
  (module-level timestamp plus a per-user limit; extend `_shared/ratelimit.ts` with a `geocode` kind
  only if it needs no schema change — otherwise in-memory spacing + per-request cap, and say so);
  timeout ~5 s; returns `{lat, lng, attribution: "© OpenStreetMap contributors"}` or
  `{found:false}`; never logs the address. Tests with mocked `fetch` (auth matrix 401/403, validation,
  UA header, URL params, not-found, upstream error, spacing with fake timers) — no real network.
- Owner venue form (`src/routes/owner.tsx`): geocode only when the address/city changed or coords are
  empty; show "© OpenStreetMap contributors" where the result is shown; on failure show manual
  latitude/longitude inputs with range validation (roughly lat 24–31, lng −88 to −79.5, hint "copy
  the pin from your maps app"); save coords with the venue.
- Resources privacy text (`src/routes/resources.tsx`, `src/i18n/en.json`, `src/i18n/es-US.json`):
  location optional, used only on your device to sort bars, never stored. Key parity en/es-US.
- E2E: update `tests/e2e/fan.spec.ts` (no geolocation call on load) and add a Near me spec on a
  phone project: granted (Playwright `geolocation` + `permissions:['geolocation']`, distances shown,
  order by distance) and denied (no permission → friendly message, city filter still works); axe clean.
- Acceptance: `npm run build` green; `npx playwright test --trace off` green; no new deps; no commit.

### T3 — security-engineer (Vera), one review of the working-tree diff
Location never leaves the device (grep for storage/URL/log/fetch of coords); geocode function auth,
input caps, rate limit, timeout, User-Agent without PII, no secrets, no address logging; RLS on new
columns (owner only own venue, admin columns still protected, anon no write); Permissions-Policy
`geolocation=(self)` only, CSP unchanged. Verdict: approve / block with defects.

### T4 — qa-engineer (Quinn), one QA pass
Phone layout (iPhone viewport and narrow-320): `npm run build`, `npx playwright test --trace off`
(+ axe), `bash tests/rls/run.sh`, screenshots of the match page with Near me granted and denied in
`/tmp/claude-0/s/489491410471/scratchpad`; delete temp specs. Verdict per definition of done.

Fix loop: one round back to the owning expert if T3 or T4 blocks, then re-check.
