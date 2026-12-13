# 07 — Testing and accessibility

## 1. Test pyramid

Where tests run (D17, no GitHub Actions CI in v1): **build** = inside `npm run build` on Netlify, so a failure blocks the deploy; **session** = in the development session before pushing app changes to `main`. QA records session results in the hand-off note.

| Layer | Tool | What | Runs |
|---|---|---|---|
| Unit | **Vitest** | Time helpers, TheSportsDB normalizer, round-selection logic, path allow-list, secret scanner, model mapping | build |
| Database / RLS | **Supabase CLI** (`supabase start`, `supabase test db` with **pgTAP**), or supabase-js tests signed in as seeded users | The role matrix in doc 03, and the doc 06 §7 tables | session (Docker, or plain Postgres with `docs/scripts/`) |
| Functions | Vitest + `fetch` mocks (or `msw`) | `/api/matches` cache headers, `requireUser`/`requireAdmin` 401/403 matrix (§2 Auth), rate limit 429, approve-flow stale detection, the GitHub call sequence, `deploy-succeeded` logging | build |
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

**Auth (D22).** Three layers. The rules come from doc 06 §6 "Login gate", doc 05 §7-§8 and doc 08.

*A. Database (RLS / pgTAP).* The cases live in `docs/scripts/rls-smoke.sql` (the Supabase engineer owns it; do not copy the SQL here). When it is ported to pgTAP, every case below needs one assertion:

| Case | Where in rls-smoke.sql (section "Auth profiles and roles") | Expect |
|---|---|---|
| Read own profile only | `fan C sees profiles`, `owner A sees profiles` | 1 row each |
| No role change | `update profiles set role=...` as fan C and owner A; insert and delete on `profiles`, as fan C and as anon | `permission denied for table profiles`; role still `fan` |
| Admin reads all | `admin sees profiles` | all rows (7 in the smoke data) |
| Email sign-up | `profile of email user` | role `fan`, `display_name` = email prefix |
| Google-shaped sign-up | `profile of Google user` (`full_name`, provider `google`) | role `fan`, `display_name` = `Ana Gómez` |
| Metadata role ignored | `metadata role ignored` (user and app metadata `role: admin`) | `fan`, `fan` |
| Admin RPCs closed to anon | `anon admin_set_featured`, `admin_set_role`, `admin_set_credits_over_80`, `deploys_this_month`, `bump_usage` | `permission denied for function` each |
| Admins only via SQL (D21, D22) | `admin_set_role(..., 'admin')` and demoting an admin | `42501`, message `admin roles are changed only in the SQL editor` |
| Anon sees no profiles | `anon sees profiles` | 0 rows |

Gaps to close in the pgTAP port (for the Supabase engineer, not edited here): the smoke test proves anon is refused by error text only. In pgTAP also assert `has_function_privilege('anon', '<fn>', 'execute')` is false for `admin_set_featured`, `admin_set_role` and `admin_set_credits_over_80`, and that every `auth.users` row has a `profiles` row (a user without a profile gets 401 from the functions). Run under real Supabase (`supabase test db`) too, because the plain-Postgres stub's default privileges differ from Supabase's.

*B. Functions (Vitest, mocked `supabaseAdmin`; runs in `npm run build`).* Test `requireUser` and `requireAdmin` once in depth, then one thin test per route. The mock replaces `auth.getUser` and the `profiles` query. Never call a real Supabase project.

| # | Request | Expect |
|---|---|---|
| 1 | No `Authorization` header | 401, handler not called |
| 2 | Malformed: `Basic abc`, `Bearer` (empty), `Bearer a b`, `bearer x` (wrong case, if the code is strict), a token with characters outside `[A-Za-z0-9._-]` | 401, `getUser` not called |
| 3 | `getUser` returns `error`, returns no user, or throws | 401, handler not called |
| 4 | Valid user, profile row missing | **401** (D22). Handler not called |
| 5 | Valid user, the `profiles` query errors | Denied, never 2xx (fail closed). 401 per D22, as in doc 06 §6 |
| 6 | `fan` and `owner` on an admin route | 403, handler not called |
| 7 | `admin` on an admin route | handler runs |
| 8 | User object has `user_metadata.role = 'admin'` and `app_metadata.role = 'admin'`, profile role is `fan` | 403 (the role comes only from `profiles`) |
| 9 | Two calls with the same token, the profile changes from `admin` to `fan` between them | Second call 403 (no role cache) |
| 10 | Any call | `getSession` is never called, and the JWT is never decoded without `getUser` |
| 11 | Every 401 and 403 | Header `Cache-Control: no-store`. Body is exactly `{"error":"unauthorized"}` or `{"error":"forbidden"}`: no token, no Supabase error text |
| 12 | A successful per-user response | Also `Cache-Control: no-store` |
| 13 | A non-admin on `/api/agent/*` while `ANTHROPIC_API_KEY` or `GITHUB_TOKEN` is missing | 401/403 first, not the 503 `agent_console_disabled` (D20). No Claude, GitHub or quota call |
| 14 | Cross-origin request (wrong `Origin`) on a user route | Rejected (doc 06 §6) |

Route coverage guard: a test lists every file in `netlify/functions/` (excluding `_shared/`) and fails when a function is neither in the exceptions list below nor calls `requireUser`/`requireAdmin` (assert it with a spy, and keep the exceptions list explicit in the test). A new function therefore cannot ship unauthenticated by accident.

Exceptions (they must **not** take a user Bearer token):

| Function | Test |
|---|---|
| `GET /api/matches` | A request with no, valid or garbage `Authorization` returns the same body. `getUser` is never called. The response keeps its public CDN headers and is not `no-store` |
| `refresh-matches`, `refresh-matches-background`, `agent-job-background` | No secret → 401. A valid **admin** Bearer without the secret → 401. A wrong secret, and a secret of a different length → 401 (no exception thrown, constant-time compare). `INTERNAL_JOB_SECRET` unset or empty on the server and an empty header → 401 (fail closed). The right secret → the handler runs. `getUser` is never called. Scheduled invocation of `refresh-matches` is the Netlify scheduler, so test its handler with the secret path only if the code has one |
| `deploy-succeeded` | Not reachable by a Bearer user token. The origin check is **to verify** (doc 06 §6, D16): write that test once the check is chosen, and do not invent one |

*B2. CSP build step (Vitest, D22).* `scripts/write-csp.mjs` must fail the build (non-zero exit, no `dist/_headers` written) when `VITE_SUPABASE_URL` is unset or empty, `http://example.com`, `https://<ref>.supabase.co.evil.com`, `https://<ref>.supabase.co/path`, `http://<ref>.supabase.co`, `https://*.supabase.co`, contains a newline (header injection), or is `http://127.0.0.1:54321` when `NETLIFY=true`. It must also refuse to run if `dist/_headers` already exists. For a valid `https://<ref>.supabase.co` it writes exactly one CSP line, with that host only, containing `object-src 'none'` and `frame-ancestors 'none'`.

*C. End-to-end (Playwright mobile projects, against local Supabase).* Run in the development session (D17). Needs Docker. Start the stack with `supabase start`, then `netlify dev` with `VITE_SUPABASE_URL=http://127.0.0.1:54321` and the local publishable key, and `SUPABASE_URL` and the local service-role key for functions (local values only; never committed). Local settings in `supabase/config.toml` must match doc 05 §8: email confirmation off, `minimum_password_length = 12`, `site_url` and `additional_redirect_urls` for the test origin (`http://localhost:8888`), and the `google` provider enabled with a dummy client id and secret (otherwise `/authorize` answers 400 instead of redirecting). The CSP is written per context by the build from `VITE_SUPABASE_URL` (doc 05 §5), so a local build allows `http://127.0.0.1:54321` and production keeps its single exact host. Do not weaken the production header to make a test pass.

Use a unique email per test (`e2e-<timestamp>-<n>@example.com`) so runs do not collide, and use `@example.com` only. Every auth screen is scanned with axe (tags `wcag2a wcag2aa wcag21a wcag21aa wcag22aa`) in both projects.

| # | Journey | Asserts |
|---|---|---|
| A1 | Sign up with a password of 12 or more characters | Signed in at once (confirmation off): Account shows "Signed in as <email>", the **Create your venue** card is visible, `profiles.role` is `fan`, a polite status says "You're logged in." |
| A2 | Weak password: 11 characters, then an empty one | The `err.password.short` message sits under the field, linked by `aria-describedby`, `aria-invalid="true"`, focus on the field, no session created. Also call the Auth API directly with 11 characters: 4xx, no user created (the server enforces it, not only the form) |
| A3 | Log out, then log in again | Account shows the signed-out state and "You're logged out."; a reload stays signed out; logging in with the same credentials restores the signed-in state; after a reload the session persists |
| A4 | Wrong password, and unknown email | Both show the **same** `err.credentials` message, form-level in a `role="alert"`, email kept, no hint which part was wrong, and no session |
| A5 | Forgot password with a registered email and with an unknown email | Both show the same `auth.forgot.sent` text with the same screen. No request or response difference the user can see. The cooldown text appears. (Timing equality is not asserted in e2e: it is flaky) |
| A6 | Reset through the `token_hash` link | See below |
| A7 | Continue with Google | The button exists with the accessible name "Continue with Google", is at least 44 px tall and as wide as the primary button, and its G mark has `aria-hidden`. Clicking it starts a navigation to `<supabase>/auth/v1/authorize?provider=google` (assert the URL path and the `provider=google` parameter, and that `redirect_to` is `<origin>/auth/callback`). Intercept that request with `page.route('**/auth/v1/authorize**', ...)` and fulfil it with a stub so nothing leaves the machine. **Never complete the real Google flow in automation** |
| A8 | Google return errors | Visit `/auth/callback?error=access_denied` → `err.google.cancelled` on Log in. Visit `/auth/callback` with no code → `err.google.failed` and the email option |
| A9 | Route guard | Signed out, open `/admin` and `/owner/venue` → the auth screen shows at that URL, no admin content flashes. Signed in as a fan, open `/admin` → no admin content, and the function returns 403 (mocked in the page test, real in the function test) |
| A10 | `returnTo` | `?returnTo=//evil.example` and `?returnTo=https://evil.example` are ignored, and the person lands on Matches |
| A11 | Offline | With `context.setOffline(true)`, submitting Log in shows `err.offline`. Browsing Matches still works |
| A12 | axe | Scan Log in, Create account, Forgot (before and after sending), Reset (form and expired state), Callback (status), the Account tab (signed out and signed in), and the sign-in **sheet** opened from "List your bar" |
| A13 | Already registered | Sign up with an email that already has an account → `err.signup.failed` is shown, the page never says the email is taken, and no session starts |

*A6 detail (reset link).* The local mail catcher is the Supabase CLI's email testing server. Older CLI versions ship Inbucket and newer ones ship Mailpit; the web UI is on port 54324 by default. **Which one the installed CLI runs, and its REST path for reading the newest message, are to verify (run `supabase status` and read the "Mailpit"/"Inbucket" URL it prints). Do not hard-code an endpoint until it has been checked; keep the lookup in one helper (`tests/e2e/helpers/mail.ts`) so only that file changes.** The test: (1) sign up a user, log out; (2) submit Forgot password for that address; (3) the helper polls the catcher (with a timeout, no fixed sleep) for the newest message to that address and extracts the link; (4) assert the link has the form `<origin>/auth/reset?token_hash=...&type=recovery`. The local recovery email template must use that form (doc 05 §8: **to verify** the template variable and `type=recovery`; set it in `supabase/config.toml` under the recovery template). If the default template carries a different URL, that is a defect to report, not something to patch around in the test; (5) open the link in a **fresh browser context** (no shared storage), which is what Mail to Safari looks like, and set a new 12+ character password; (6) assert "Password updated. You're logged in.", the query string is removed from the address bar (`history.replaceState`), the old password no longer logs in and the new one does, and reopening the same link shows the expired state (`auth.reset.expired.title`, no password form); (7) a second session of the same user opened before the reset (a second context) is signed out after its next refresh (`signOut({ scope: 'others' })`, **to verify** timing: poll for the signed-out state, do not sleep); (8) the link visited with a bare GET (no script) does not consume the token: fetch it with `request.get`, then open it in the browser and the reset still works (email-scanner case).

*Manual, on real devices (before release, with the checklist in §4).* Automation cannot do these. Run each on an iPhone (Safari and the installed Home Screen app) and an Android phone (Chrome and the installed app):
1. Continue with Google from a signed-out Account tab. Record where the return lands: back in the installed app, or in the browser (open question in doc 08 §10 and doc 05 §8). Expected: signed in, role `fan`, returned to the saved `returnTo`. If the return lands in Safari and the PWA stays signed out, report it as a defect against doc 04/doc 05 §8 (fallback in doc 05 §8: implicit flow for OAuth only).
2. Cancel on Google's screen → `err.google.cancelled`. Block third-party sign-in or go offline mid-flow → `err.google.failed` or `err.offline`, and the Matches screen still works.
3. Google sign-up with an address that already has a password account: record what happens (linked or separate user). Doc 05 §8 documents linking as a risk; this is evidence for the security review, not a pass/fail.
4. Password reset from the Mail app on the iPhone, with the installed PWA present: the link opens in Safari, the reset works, and the person logs in again in the PWA.
5. A password manager (iCloud Keychain, Google Password Manager) offers to save on Create account and fills on Log in.
6. VoiceOver and TalkBack on every auth screen: heading announced on change, errors announced once, the show-password button keeps its name, the sheet traps focus. Largest Dynamic Type and 200% zoom: no truncation at 320 px.
7. Reset and callback pages are not served from the service worker cache: go offline after opening `/auth/reset` and reload; it must say a connection is needed.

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
1. Fan: open `/` → sees matches grouped by Eastern day → filters to La Liga → opens a match → picks the city "Miami" → Featured venue is first, the rest by name, and no Doral venue shows → the Directions link's `destination=` is the encoded address. No geolocation prompt appears on load; it appears only after tapping "Near me" (D25).
2. Owner: sign up with email and a password of 12 or more characters (local Supabase, confirmation off, so the person is signed in at once; no mail step, D22) → create a venue (status pending, hidden from fans) → admin approves → owner lists a match with sound off and a special → the fan sees "Sound off" and the special.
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
- Distances appear only after a "Near me" tap (D25, miles); otherwise show the city and the address as text.
- Links say where they go: "Directions to The Pub, opens Maps", not "Click here".

**Interaction**
- Touch targets at least **44×44 CSS px** for primary buttons. WCAG 2.2's 2.5.8 minimum is 24×24, but 44 suits use in a bar.
- Visible focus rings (`:focus-visible`), logical tab order, and focus moves to the new screen's heading on route change. Announce route changes with an `aria-live="polite"` region.
- The city picker is a real labelled control (`<select>` or a list of buttons with `aria-pressed`). Location is asked only after tapping "Near me" (D25).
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
- VoiceOver on iPhone (Safari and the installed PWA) and TalkBack on Android: complete fan journey 1 and owner journey 2, plus the auth screens (see "Manual, on real devices" in §2).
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

### Auth build checklist (D22)

The one place for the auth build items. Tick each when it is done and verified.

- [ ] `netlify/functions/_shared/auth.ts` exports `requireUser` and `requireAdmin` exactly as in doc 06 §6 (Bearer parse, `auth.getUser`, `profiles.role` read on every request, 401/403 with `no-store` and a generic body). Every user-facing function calls one of them. The function matrix and the route-coverage guard in §2 pass inside `npm run build`.
- [ ] Missing profile or a `profiles` query error returns **401** (D22), as in doc 06 §6's sample code. Test rows 4 and 5 in §2 cover it.
- [ ] Supabase dashboard settings for the one project (D23), from doc 05 §8: Email provider on, **Confirm email off**, **minimum password length 12**, Google provider on (client ID and secret pasted only in the dashboard), manual identity linking off, leaked-password protection off or on per plan, rate limits at their defaults. Local `supabase/config.toml` matches (§2 C).
- [ ] Env vars (doc 05 §4): the browser has only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Functions have `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (secret) and `INTERNAL_JOB_SECRET` (secret). All in the Production context only; Deploy Previews and branch deploys are off (D23). The Google client secret and the SMTP password are in no Netlify variable and not in the repo. `npm run build` secret scan passes on `dist/`.
- [ ] Redirect URLs (doc 05 §7): production has exact URLs `/auth/reset` and `/auth/callback` and **no wildcard, no `*.netlify.app`**. No preview entries (D23). Localhost only in the local stack's `supabase/config.toml`. Test each entry against the local stack, then once on production. Google's authorized redirect URI is the project's Supabase `/auth/v1/callback`.
- [ ] Headers (doc 05 §5): `/auth/*` returns `Cache-Control: no-store` and `Referrer-Policy: no-referrer` (verify on the SPA-rewritten route). CSP `connect-src` allows the one project host only (the local host only in a local build).
- [ ] Service worker never caches `/auth/*` or `<project-ref>.supabase.co/auth/v1/*` (doc 04).
- [ ] **Custom SMTP before public launch (F1; not in v1, D23).** In v1 Supabase's built-in mail reaches only team addresses, so test the reset journey with a team-member address. Before public launch: configure custom SMTP, send a real reset to an outside address (Gmail and iCloud) and confirm it arrives, is not in spam, and the link works.
- [ ] **Admin needs Google (D23, F7).** `requireAdmin` returns 403 for an admin with a password session and passes with a Google session (unit test with mocked tokens); `is_admin()` is changed as in doc 03 and its RLS tests pass before any admin screen ships; the UI shows "Sign in with Google to open admin pages".
- [ ] Admin promotion only through `supabase/manual/promote-admin.sql` (D21), after checking `auth.identities` (doc 05 §8). No real email committed.
- [ ] Open items recorded as risks, not forgotten: Confirm email off, no CAPTCHA, sign-up reveals existing emails (doc 05 §8 "Accepted risks").

### Definition of done for the D22 auth change

Docs and SQL only, so no deploy and no Netlify credit is spent (D3). A change is done when:
- **Verified now:** the psql smoke test, run on 2026-12-13 on a throwaway Postgres 16 cluster: 18 errors in the header's order and every result row as listed (fan, `Ana Gómez`, metadata role ignored, 1/1/7/0 profile counts). To repeat: run `docs/scripts/supabase-auth-stub.sql`, then `supabase/migrations/*.sql`, then `docs/scripts/rls-smoke.sql` with `ON_ERROR_STOP 0`, and compare with the expected list at the top of the smoke file (18 errors, in the listed order, and the listed results). This covers the RLS and trigger rows in §2 A, on plain Postgres 16 with a stub for `auth`.
- **Not verifiable until the app exists:** the function matrix (needs `_shared/auth.ts` and the handlers), every Playwright journey and axe scan (needs the screens, local Supabase config and a CSP that allows the local origin), the reset link and mail-catcher steps (the tool and template are **to verify**), the custom SMTP delivery, the dashboard settings and redirect URLs, the Lighthouse run, and the real-device Google round trip on iPhone and Android. Also not covered by the stub: real `supabase test db` behaviour of `auth.uid()`, EXECUTE grants for `anon` under Supabase's default privileges, and the real signup trigger path through GoTrue. Re-run those with `supabase start` once Docker is available.
- Doc conflicts found while writing this plan are listed in the QA hand-off and must be fixed by their owners.

Agent Console commits get only the build gate. That is acceptable because agents cannot change `supabase/**`, `netlify/**`, `scripts/**`, `docs/scripts/**`, `docs/decisions.md` or dependencies (doc 06 §6, D19). A GitHub Actions CI running all of this on every pull request is a future improvement.

## 5. QA status, wave 3 (2026-12-13, Quinn)

Run in the development session (D17). `npm run build` green (159 Vitest tests, secret scan OK). `npm run build && npx playwright test --trace off`: 21 specs x 3 projects (iPhone 13 and Pixel 7 profiles on Chromium, 320 px viewport) = 63 passed, all network mocked with `page.route`.

| Item | Status |
|---|---|
| Fan journey (ET times, Featured first, Demo, sound, special, Maps link, city filter, no geolocation on load, D25) | Pass (e2e `fan.spec.ts`) |
| No horizontal overflow at 320 px; nav and primary targets >= 44 px | Pass |
| Auth forms and Google button; fan sees no Admin or My venue | Pass (`roles.spec.ts`) |
| Owner dashboard; fan, password-admin and Google-admin on `/admin` | Pass |
| Agent Console disabled state, zero requests to `/api/agent-chat` and `/api/agent-approve` | Pass (`console.spec.ts`) |
| Offline cases (b) and (d) of doc 04 section 4.1 | Pass (`offline.spec.ts`); cases (a) and (c) not automated |
| axe WCAG 2.2 AA, light mode, 6 screens, zero serious or critical | Pass (`a11y.spec.ts`) |
| pgTAP / RLS (`tests/rls/run.sh`) | Not run by QA in this session (no Postgres in the sandbox); owner: Rafa |
| Lighthouse | To run on the first deploy (not installed) |
| Real iPhone and Android, VoiceOver, TalkBack, WebKit, Google round trip, dark mode, Spanish | To verify on real devices |

### Orchestrator gate run before the push to `main` (2026-12-13)
- `npm run build`: 159 Vitest tests, check-architecture OK, secret scan OK.
- `bash tests/rls/run.sh` (RLS/pgTAP-style SQL suites on Postgres 16): ALL SUITES GREEN.
- `npx playwright test --trace off`: 63 passed (iPhone 13 profile on Chromium, Pixel 7, 320 px).
- Lighthouse 12 on a local `vite preview` of `/how-it-works`: performance 91, accessibility 100, best practices 96. Re-run on the live site after the first deploy (pages that need `/api/matches` and Supabase can only be measured there).
- QA's directions defect closed: the destination is now "{address}, {city}, FL".
