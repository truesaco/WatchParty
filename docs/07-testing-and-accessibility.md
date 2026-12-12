# 07 — Testing and accessibility

## 1. Test pyramid

Where tests run (D17, no GitHub Actions CI in v1): **build** = inside `npm run build` on Netlify, so a failure blocks the deploy; **session** = in the development session before pushing app changes to `main`. QA records session results in the hand-off note.

| Layer | Tool | What | Runs |
|---|---|---|---|
| Unit | **Vitest** | Time helpers, TheSportsDB normalizer, round-selection logic, path allow-list, secret scanner, model mapping | build |
| Database / RLS | **Supabase CLI** (`supabase start`, `supabase test db` with **pgTAP**), or supabase-js tests signed in as seeded users | The role matrix in doc 03, and the doc 06 §7 tables | session (Docker, or plain Postgres with `docs/scripts/`) |
| Functions | Vitest + `fetch` mocks (or `msw`) | `/api/matches` cache headers, `requireAdmin` 401/403, rate limit 429, approve-flow stale detection, the GitHub call sequence, `deploy-succeeded` logging | build |
| End-to-end | **Playwright** with mobile emulation (`devices['iPhone 15']`, `devices['Pixel 7']`) against `netlify dev` | Core journeys, offline mode, install metadata | session |
| Accessibility | **@axe-core/playwright** inside the e2e tests, plus manual screen-reader passes | WCAG 2.2 AA | session, plus before release |
| Performance | Lighthouse CI (mobile) | Performance and accessibility ≥ 90 | session, before release |

**Never call real third parties in automated tests.** Record TheSportsDB fixtures once (the `scripts/check-thesportsdb.sh` output, or saved JSON in `tests/fixtures/tsdb/`) and replay them. Mock the Claude API and GitHub, and assert on the requests your code would send. An occasional manual smoke run (for example `docs/scripts/check-thesportsdb.sh`) may call the real APIs.

## 2. Specific tests to write

**Time (doc 02):**
- `parseTsdbTimestamp('2026-12-13T14:00:00')` → shows `9:00 AM EST`.
- DST: `2027-03-14T13:00:00` (after the switch, EDT) → `9:00 AM EDT`; `2027-03-13T14:00:00` → `9:00 AM EST`.
- Day grouping: `2026-12-14T01:00:00` UTC is grouped under **Dec 13** in Eastern time.
- `strTimeLocal` is ignored, even when present and different.

**Feed normalizer:**
- Handles `{"events": null}`, `{"results": [...]}` (team `eventslast`), an empty `strTimeLocal`, `strPostponed: "yes"`, and statuses `NS`, `FT`, `2H`.
- Round logic: given `eventsnextleague` with `intRound: 15`, it requests rounds 15 and 16 with the right season string (`2026-2027` vs `2026` for Peru).
- Pacing: at least 2.1 s between calls (fake timers). A 429 response keeps the old data.

**RLS (doc 03 matrix, one assertion per cell):** see `docs/scripts/rls-smoke.sql` for a working starting point, then port it to pgTAP:
```sql
select set_config('request.jwt.claim.sub', '<owner-a-uuid>', true);
set local role authenticated;
select throws_ok($$ update venues set is_featured = true $$, '42501');
select is((select count(*) from venues where owner_id <> '<owner-a-uuid>' and status <> 'approved'), 0::bigint);
```
Also (D21): an owner setting `website = 'javascript:alert(1)'` fails with `23514` (check violation) and `https://example.com` succeeds; as admin, `admin_set_role(<user>, 'admin')` and changing an existing admin's role both fail with `42501`, while `admin_set_role(<user>, 'owner')` succeeds.

**`/api/matches` (D21):** `?days=10&foo=1` returns the same body as `?days=10`; the response carries `Netlify-Vary: query=from|days|league`; `days=999` or `league=abc` fall back to the defaults.

**Agent Console (doc 06):**
- The allow-list rejects `../netlify.toml`, `netlify/functions/agent-approve.mts`, `.github/workflows/x.yml`, `/etc/passwd`, `src/../package.json`, `docs/decisions.md` and `docs/scripts/check-thesportsdb.sh` (D19), and accepts `src/routes/matches.tsx` and `docs/02-thesportsdb.md`.
- With no `ANTHROPIC_API_KEY`, chat and job start return 503 `agent_console_disabled` and make no Claude call; with no `GITHUB_TOKEN`, Approve returns 503 and makes no GitHub call. A non-admin still gets 401/403 first (D20).
- The secret scanner flags `sk-ant-…`, `github_pat_…`, a JWT and `VITE_SUPABASE_SERVICE_ROLE_KEY`.
- Approve with a changed blob SHA → `stale`, and no GitHub write calls are made.
- Approve sends only `proposalId`, and a body containing `files` is ignored.
- A non-admin JWT gets 403 on every `/api/agent/*` route. Approve returns a clear error, and makes no GitHub call, when `deploys_this_month()` is 8 or more or the month's `credits_over_80` flag is set (D16). With 7 it commits.
- `deploy-succeeded` writes one `deploy_log` row for a production deploy, none for a Deploy Preview, and none for a repeated deploy ID.
- Agent jobs make **no** GitHub requests (D4). Assert that the job loop never reads `GITHUB_TOKEN`.

**E2E journeys (Playwright, mobile):**
1. Fan: open `/` → sees matches grouped by Eastern day → filters to La Liga → opens a match → picks the city "Miami" (D18) → Featured venue is first, the rest by name, and no Doral venue shows → the Directions link's `destination=` is the encoded address. No geolocation prompt appears.
2. Owner: sign up (Supabase local inbucket for the magic link) → create a venue (status pending, hidden from fans) → admin approves → owner lists a match with sound off and a special → the fan sees "Sound off" and the special.
3. Offline: load `/`, then `context.setOffline(true)`, reload → the cached match list still renders, with an offline badge.
4. PWA metadata: fetch `/manifest.webmanifest` and assert `display`, `start_url`, and 192/512 icons. Assert `navigator.serviceWorker.controller` is set after reload.
5. Agent Console (with a mocked Claude API and GitHub): chat streams text, a job produces a proposal, the diff is shown, and Approve calls the mocked commit endpoints in order.

Pass `--trace off` unless you are debugging a failure (traces are expensive).

## 3. Accessibility (target: WCAG 2.2 AA)

The audience includes older fans, bright sunlight outdoors, one-handed use in a crowded bar, and Spanish speakers. Requirements:

**Content and semantics**
- One `<h1>` per screen. Match cards are `<article>`s with a heading: "Arsenal vs Bournemouth".
- Kickoff is a `<time datetime="…Z">` with full text: "Sun, Dec 13, 9:00 AM EST".
- **Sound on/off and Featured are never conveyed by colour or icon alone.** Use a text label ("Sound on", "Featured") plus an icon with `aria-hidden="true"`.
- Team badges: `alt=""` when the team name is printed next to it (decorative). Otherwise `alt="Arsenal crest"`.
- No distances in v1 (D18). Show the city and the address as text.
- Links say where they go: "Directions to The Pub, opens Maps", not "Click here".

**Interaction**
- Touch targets at least **44×44 CSS px** for primary buttons. WCAG 2.2's 2.5.8 minimum is 24×24, but 44 suits use in a bar.
- Visible focus rings (`:focus-visible`), logical tab order, and focus moves to the new screen's heading on route change. Announce route changes with an `aria-live="polite"` region.
- The city picker is a real labelled control (`<select>` or a list of buttons with `aria-pressed`). v1 never asks for location (D18).
- Forms (owner dashboard): every input has a `<label>`; errors are linked with `aria-describedby` and announced; autofill attributes are set (`autocomplete="email"`, `tel`, `street-address`).
- Toggles (sound on/off) are real `<button aria-pressed>` or `<input type="checkbox">` with labels, not clickable `div`s.
- The agent chat log is `role="log"` with `aria-live="polite"`. Streaming text is announced in sentence-sized chunks, not token by token.
- Respect `prefers-reduced-motion` (no auto-animating score tickers or carousels) and support `prefers-color-scheme` dark mode, keeping contrast.

**Visual**
- Text contrast ≥ 4.5:1 (≥ 3:1 for large text and UI components). Check the Featured badge and the pitch-green theme in both light and dark modes.
- Layout must work at 320 px width and at 200% text zoom without horizontal scrolling. Use `rem` units, and never `user-scalable=no`.

**Language**
- `<html lang="en">`. Plan for **Spanish (`es-US`)** from day one: keep strings in message files (for example with a small i18n helper), format dates with `Intl` and the active locale, and set `lang` when switching. Team and league names stay as provided by the API.

**Manual checks before each release**
- VoiceOver on iPhone (Safari and the installed PWA) and TalkBack on Android: complete fan journey 1 and owner journey 2.
- Keyboard-only on desktop for the admin and Agent Console.
- Zoom to 200%, and iOS Dynamic Type at its largest setting.

## 4. Test order (no GitHub Actions CI in v1, D17)

Inside `npm run build` on Netlify (every app-changing push to `main`, including Agent Console approvals):

```
build-agents → lint/typecheck → vitest (unit + function tests with mocks) → architecture check → vite build → secret scan of dist/
```

A failure stops the deploy, and the previous deploy stays live. Docs-only commits skip the build entirely (D3).

In the development session, **before** pushing app changes to `main`:

```
supabase start && supabase test db   (or plain Postgres + docs/scripts/)  → playwright (mobile projects, axe) against netlify dev → lighthouse (mobile)
```

Agent Console commits get only the build gate. That is acceptable because agents cannot change `supabase/**`, `netlify/**`, `scripts/**`, `docs/scripts/**`, `docs/decisions.md` or dependencies (doc 06 §6, D19). A GitHub Actions CI running all of this on every pull request is a future improvement.
