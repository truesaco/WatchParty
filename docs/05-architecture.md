# 05 — Architecture: static Netlify site + Netlify Functions + Supabase

> Plan: **Netlify Free** (300 credits/month, hard limit, so the site pauses if exceeded). See the credit budget in [decisions.md](decisions.md) D3.

Sources: Netlify docs on [Functions overview](https://docs.netlify.com/build/functions/overview/), [Functions configuration](https://docs.netlify.com/build/functions/configuration/) (60 s sync, 15 min background, 20 MB streamed), [Functions API](https://docs.netlify.com/build/functions/api/) (streaming, `context.waitUntil`), [Background Functions](https://docs.netlify.com/build/functions/background-functions/), [Scheduled Functions](https://docs.netlify.com/build/functions/scheduled-functions/) (30 s), [Caching overview](https://docs.netlify.com/build/caching/caching-overview/) (`durable`, `stale-while-revalidate`), Netlify Blobs, environment variables. Supabase docs on Auth, Postgres and RLS.

## 1. Big picture

```
                 ┌──────────────────────── Phone (PWA) ────────────────────────┐
                 │  Static app shell (Vite build) + service worker (Workbox)   │
                 │  supabase-js with the PUBLISHABLE key  ──► Supabase (RLS)   │
                 │  fetch('/api/...') ─────────────┐                            │
                 └─────────────────────────────────┼────────────────────────────┘
                                                   ▼
┌──────────────────────────────── Netlify ──────────────────────────────────────┐
│ CDN (static files, durable cache for /api/matches)                             │
│ Functions (Node, server-only env vars):                                        │
│   GET  /api/matches              public, CDN-cached, reads Supabase            │
│   refresh-matches (scheduled) ─► refresh-matches-background (15 min) ─► TheSportsDB │
│   /api/agent-*                   admin only (doc 06) ─► Claude API, GitHub API │
│   deploy-succeeded (event)       logs each production deploy (D16)             │
│ No Netlify Blobs in v1: job state and counters live in Supabase (ADR 0003)     │
└────────────────────────────────────────────────────────────────────────────────┘
                 │ service-role key (server only)         ▲ git push to main
                 ▼                                        │ (auto build + deploy)
          Supabase Postgres + Auth                 GitHub repo truesaco/WatchParty
```

Why this split:

- **Static and CDN-first.** Fans mostly read. The match list is the same for everyone, so it is cached at the edge and works offline.
- **Direct supabase-js from the browser** for the venue list (`rpc('venues_for_match')`, D15) and for user-scoped reads and writes (owner dashboard, admin screens). RLS (doc 03) is the security boundary, and no custom API code is needed for basic CRUD.
- **Netlify Functions only where a secret or a third party is involved**: TheSportsDB (rate limit), the service-role key, the Claude API and GitHub.

## 2. Suggested repository layout

```
/
├─ docs/                         ← this folder
├─ .claude/agents/*.md           ← agent definitions (doc 06)
├─ docs/adr/NNNN-*.md            ← architecture decision records (D15 → ADR 0001)
├─ index.html, src/              ← front end (Vite + a light framework, e.g. Preact/React/Svelte)
│   ├─ app.tsx                   ← router shell; every route is a lazy chunk
│   ├─ lib/ (supabase.ts, time.ts, i18n.ts, auth.ts, leagues.ts)   ← shared, no UI
│   ├─ components/               ← shared UI + screen helpers; matchesData.ts is the one /api/matches client
│   ├─ routes/ (home, match, auth/*, account, owner, admin/index, admin/agents/*, info pages)
│   └─ pwa/                      ← service worker registration (doc 04; Workbox generateSW in vite.config.ts)
├─ public/ (manifest.webmanifest, icons/, screens/)
├─ netlify/functions/
│   ├─ matches.mts
│   ├─ refresh-matches.mts              (scheduled: export const config = { schedule: '0 */6 * * *' }, D3)
│   ├─ refresh-matches-background.mts   (does the slow TheSportsDB calls)
│   ├─ deploy-succeeded.mts             (event function: logs production deploys, D16)
│   ├─ agent-list.mts, agent-chat.mts, agent-job-start.mts, agent-job-background.mts,
│   │  agent-job-status.mts, agent-approve.mts
│   └─ _shared/ (auth.ts, ratelimit.ts, github.ts, allowlist.ts, claude.ts, jobs.ts, tsdb.ts)
├─ scripts/ (build-agents.mjs, check-architecture.mjs, write-csp.mjs, scan-secrets.mjs)   ← run by npm run build
├─ generated/agents.json        ← written by build-agents.mjs (gitignored, D10)
├─ supabase/migrations/20261212000000_auth_profiles_roles.sql  ← schema, roles, RLS (doc 03 summarises it)
├─ supabase/migrations/20261212000001_agent_console.sql       ← doc 06 §7 tables
├─ supabase/migrations/20261213000000_admin_google_deploy_count.sql ← D23 is_admin(), admin_add_match, D24 count
├─ supabase/manual/promote-admin.sql     ← run by hand in the SQL editor: the only way to make an admin (D21, D22)
├─ supabase/manual/seed-demo-venues.sql  ← "(Demo)" venues (D9), run by hand
├─ tests/ (unit, functions, rls, e2e, fixtures/tsdb)   ← doc 07
└─ netlify.toml                         (no .github/workflows in v1, D17)
```

`netlify.toml` essentials:

```toml
[build]
  command   = "npm run build"        # build-agents → typecheck → vitest → architecture check → vite → write-csp → secret scan (D17)
  publish   = "dist"
  # D3: skip builds (and deploy credits) when only docs, agent files or supabase/ (applied by hand) changed. Exit 0 = skip.
  # It must sit in [build]: Netlify ignores it anywhere else.
  ignore    = "git diff --quiet $CACHED_COMMIT_REF $COMMIT_REF -- . ':(exclude)docs' ':(exclude).claude' ':(exclude)CLAUDE.md' ':(exclude)*.md' ':(exclude)knowledge' ':(exclude)supabase'"

[build.environment]
  NODE_VERSION = "22"

[functions]
  node_bundler   = "esbuild"
  # No global included_files: Netlify concatenates [functions] and [functions."name"] lists, so a global
  # list would ship the snapshot and the system prompts in every function. agents.json is imported (bundled).

[functions."agent-chat"]             # system prompts (agent file bodies), server only
  included_files = [".claude/agents/*.md"]

[functions."agent-job-background"]   # prompts + the allow-listed source snapshot the job tools read (D4)
  included_files = [".claude/agents/*.md", "src/**", "public/**", "docs/**", "tests/**", "index.html"]

# No /api/* redirect: each function that serves a public path declares `config.path` (matches.mts, agent-*).
# No [[headers]] either: every header comes from dist/_headers (ADR 0002).

[[redirects]]                        # SPA fallback
  from = "/*"
  to   = "/index.html"
  status = 200
```

Every function that serves an `/api/*` path declares `export const config = { path: '/api/...' }`, so there is no `/api/*` redirect. Agent paths as built: `/api/agent-list`, `/api/agent-chat`, `/api/agent-job-start`, `/api/agent-job-status`, `/api/agent-approve` (doc 06 §2). Background functions have no path and are started at `/.netlify/functions/<name>` with `INTERNAL_JOB_SECRET`. **To verify on the first deploy:** that a `config.path` function wins over the SPA fallback (`curl -sI <site>/api/matches`), and that `included_files` land under the function's working directory (`process.cwd()`), which `loadSystemPrompt` and the job snapshot rely on.

## 3. Main data flows

**Match feed (server → DB → CDN → phone)**
1. Every 6 h (decision D3) the scheduled function `refresh-matches` (30 s limit) calls `refresh-matches-background` and returns.
2. The background function makes about 36 paced TheSportsDB calls (doc 02 §2) and upserts normalized rows into `matches` with the service-role key. It skips the run when the newest `matches.updated_at` is under 30 minutes old (cooldown). No raw-response copy is kept in v1 (no Blobs, ADR 0003).
3. `GET /api/matches?from=now&days=10&league=…` reads Supabase and responds with `Netlify-CDN-Cache-Control: public, durable, max-age=300, stale-while-revalidate=3600` and `Netlify-Vary: query=from|days|league`. **It reads only those three parameters and ignores all others (D21)**: `from` must be `now` (anything else → `now`), `days` an integer 1–14 (else 10), `league` one of the configured league IDs (else all). Because the cache key uses only those three, a stranger adding random parameters gets the cached answer and doesn't run the function.
4. The phone's service worker caches it stale-while-revalidate. The UI groups it by Eastern-time day.
5. The app has one client for it, `src/components/matchesData.ts`, which always asks `?days=14` (one CDN cache entry for every screen) and keeps the answer in memory for 5 minutes, so Home, Match and Owner share one fetch. The Match page falls back to a direct `matches` read (public RLS) only for an ID that is not in the list. A match an admin adds by hand (D8) appears in `/api/matches` once the CDN entry is refreshed (5 minutes), and on a phone one load later, because the service worker serves its stale copy first. There is no cache purge in v1.

**Fan picks a match**
1. The fan opens a match and, if they want, picks a city (default "All cities") or taps "Near me" (D25). Location is asked only after that tap and never leaves the device.
2. The browser calls `supabase.rpc('venues_for_match', { p_match, p_city })` directly. There is no function in between (D15, [ADR 0001](adr/0001-venues-read-direct-rpc.md)).
3. The cards render, Featured first. Directions use address deep links (doc 03).

**Owner lists a match**
1. The owner signs in (Supabase Auth: email + password or Continue with Google, D22, doc 08) and creates a venue. The trigger forces `pending` and promotes the user's role to `owner`.
2. The owner picks a match from `matches` and does `insert into venue_matches`. RLS checks `owns_venue(venue_id)`.

**Admin**
1. Approve: `update venues set status='approved'` (allowed only for admins by the trigger and policy).
2. Feature: `rpc('admin_set_featured', { p_venue, p_featured: true, p_until })`.

## 4. Environment variables

Set in Netlify → Site configuration → Environment variables. Give every variable an explicit **scope** and **deploy context**. Mark secrets as **secret** values and give them the **Functions** scope only, so they are not exposed to the build output.

**Naming (D22):** the project keeps Vite's default prefix, `VITE_`. Vite exposes only `VITE_`-prefixed variables to client code (`import.meta.env`), so nothing else reaches the bundle. Do not set `envPrefix` in `vite.config` to anything broader (an empty value would expose every variable). The name `PUBLIC_` is not used.

| Variable | Scope | Used by | Secret? | Notes |
|---|---|---|---|---|
| `VITE_SUPABASE_URL` | Builds; Production (the only context in v1, D23) | browser (inlined at build time) | no | Supabase project URL. Vite writes it into the bundle, so it is a public build input. A changed value needs a new deploy (counts toward D3). |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Builds; Production | browser (inlined at build time) | no | Publishable key only. Never the service-role or secret key. RLS protects the data. |
| `SUPABASE_URL` | Functions; Production (same project as `VITE_SUPABASE_URL`) | functions (`createClient`, doc 02 §5) | no | No prefix, so Vite never inlines it. |
| `SUPABASE_PUBLISHABLE_KEY` | Functions; Production | `/api/matches` only | no | Same value as `VITE_SUPABASE_PUBLISHABLE_KEY`. The public matches endpoint reads through the `matches: public read` policy with this key and never holds the service role; without it the endpoint answers 500 (fails closed). |
| `SUPABASE_SERVICE_ROLE_KEY` | Functions | functions | **yes** | Bypasses RLS. Used only by functions: `refresh-matches-background`, `deploy-succeeded`, `requireAdmin` (role lookup), the rate-limit counters and the agent functions. Never in the browser. |
| `TSDB_KEY` | Functions | functions | no | `123` for now. A premium key later. |
| `ANTHROPIC_API_KEY` | Functions; Production only | `agent-chat`, `agent-job-background` | **yes** | **Not set in v1 (D20).** When added: Production context only (D21). doc 06 |
| `GITHUB_TOKEN` | Functions; Production only | agent-approve **only** | **yes** | One fine-grained PAT: this repo only, Contents read/write (D4). **Not set in v1 (D20).** When added: Production context only (D21). |
| `SITE_ID` | Functions; Production | `deploy-succeeded` (D24 item 3) | no | The Netlify site ID, set explicitly. The function inserts a `deploy_log` row only when the event's `site_id` equals it; unset means no rows (fails closed). Whether Netlify also injects it at runtime is to verify. |
| `INTERNAL_JOB_SECRET` | Functions; Production | `refresh-matches`, `agent-job-start` and their background functions | **yes** | Shared secret on the internal call that starts a background function. Optional for the match refresh: when it is not set, `refresh-matches` and `refresh-matches-background` derive one from `SUPABASE_SERVICE_ROLE_KEY` (HMAC-SHA256, `_shared/internal-secret.ts`). The Agent Console still needs it set |

The repository is not an env var: `_shared/github.ts` fixes it to `truesaco/WatchParty` (D4: one repo, one token).

**Not in Netlify at all:** the Google OAuth client secret (D22). It lives only in the Supabase dashboard (Authentication → Providers → Google). It is not a Netlify variable, not under `VITE_` or `SUPABASE_`, and not in the repo. The Google client's authorized redirect URI is the Supabase callback (`https://<project-ref>.supabase.co/auth/v1/callback`), not our site. Set up the Google client once, for the one Supabase project (D23).

**What the browser gets (D22):** only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, inlined at build time. Email and password, Google and password reset all run through Supabase Auth from the browser with that key. The browser never holds the Google secret, the service-role key, `ANTHROPIC_API_KEY`, `GITHUB_TOKEN` or `INTERNAL_JOB_SECRET`.

**Deploy contexts (D21, D23):** v1 has **one Supabase project and no staging**, and **Deploy Previews and branch deploys are turned off** in Netlify (there is no pull-request flow, D2). So every variable above is set for the **Production** context only, and no other context ever builds. If previews are turned on later: create a separate Supabase project for them first, give them only that project's values and their own `INTERNAL_JOB_SECRET`, and never `ANTHROPIC_API_KEY` or `GITHUB_TOKEN` (D21). No secret gets the Builds scope.

**Rule:** a variable whose name carries the bundler's public prefix (`VITE_` here; `NEXT_PUBLIC_` and others in other stacks) is compiled into JavaScript that anyone can read. Secrets must never carry one. `npm run build` runs a secret scan that fails the build if `dist/` contains `sk-ant-`, `github_pat_`, `ghp_`, `sb_secret_` or the service-role JWT. Changing any variable takes effect only on the next deploy, and a `VITE_` change is a deploy by itself (D3 budget).

## 5. Security headers (all pages)

All response headers come from one generated file, `dist/_headers`, written by `scripts/write-csp.mjs` after `vite build` ([ADR 0002](adr/0002-all-headers-in-generated-headers-file.md)). `netlify.toml` carries **no** `[[headers]]` blocks, so there is no unsourced `_headers`/`netlify.toml` merge. The file it writes (`<supabase-host>` as below):

```
/*
  Content-Security-Policy: <the policy below>
  Referrer-Policy: strict-origin-when-cross-origin
  X-Content-Type-Options: nosniff
  Permissions-Policy: geolocation=(self), camera=(), microphone=()  # location only after a Near me tap (D25)

/auth/*                                                             # reset and OAuth return pages (D22, §8)
  Cache-Control: no-store
  Referrer-Policy: no-referrer

/sw.js
  Cache-Control: no-cache

/manifest.webmanifest
  Content-Type: application/manifest+json

/assets/*
  Cache-Control: public, max-age=31536000, immutable
```

**Auth and the CSP (D22, security review 2026-12-12).** Google sign-in needs no CSP change: `signInWithOAuth` is a top-level navigation (site → `<project-ref>.supabase.co/auth/v1/authorize` → `accounts.google.com` → Supabase callback → our `/auth/*` page), and CSP has no directive that governs top-level navigation, so `connect-src` is not involved. `form-action 'self'` breaks nothing, because our auth forms never submit natively: they call `preventDefault()` and supabase-js `fetch`es the Auth API, which is `connect-src`. Every Auth call (`/auth/v1/signup`, `/token`, `/recover`, `/user`, `/logout`) goes to the one project host, so `connect-src` is now pinned to `https://<project-ref>.supabase.co` instead of `*.supabase.co`, which would let injected script send data to any attacker-owned Supabase project.

Each deploy context therefore gets its own pinned host, generated at build time (below). Do not render Google profile pictures (`user_metadata.avatar_url`, `*.googleusercontent.com`) in v1: that keeps `img-src` unchanged and shares less personal data. The `/auth/*` block keeps reset and return pages out of every cache and stops them from sending a referrer. **To verify:** that Netlify applies path headers to SPA-rewritten routes (not sourced; see the test and fallback in `knowledge/netlify-engineer/docs/04-headers-csp-and-auth-routes.md`).

**CSP per deploy context (D22, F5).** `connect-src` and `img-src` name one exact Supabase host per build: the one hosted project in Production (D23: no staging, no previews), and `http://127.0.0.1:54321` for a local `supabase start` stack. A static value cannot cover both, so the build writes it. `scripts/write-csp.mjs` runs after `vite build` inside `npm run build`. It reads `VITE_SUPABASE_URL` (Builds scope, per context), accepts only `https://<project-ref>.supabase.co`, or `http://127.0.0.1:54321` on a local build outside Netlify, and fails the build otherwise. It writes `dist/_headers` with every header block above, including the full CSP for that host (ADR 0002). `netlify.toml` sets no headers, so one source sets them all. The simplest option was chosen over `[context.deploy-preview]` header overrides, because that support is not sourced. **To verify** (locally with a production-like build where possible, else on the first production deploy, batched with a real change): `curl -sI` shows exactly one CSP with the project host, the `Referrer-Policy`, `X-Content-Type-Options` and `Permissions-Policy` headers are present, and `/auth/reset` answers with `Referrer-Policy: no-referrer` (both `/*` and `/auth/*` match it; which value wins is not sourced, see ADR 0002). `scripts/**`, `public/_headers` and `netlify.toml` are on the Agent Console deny-list (D6, D19), so agents cannot change the CSP.

The policy the script writes (this line is the source of truth; `<supabase-host>` is the one host accepted above, for example `https://<project-ref>.supabase.co`):

```
Content-Security-Policy: default-src 'self'; img-src 'self' https://r2.thesportsdb.com <supabase-host> data:; connect-src 'self' <supabase-host>; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'
```

There is deliberately no `manifest-src` or `worker-src`: both fall back to `default-src 'self'`, which allows our same-origin `/manifest.webmanifest` and `/sw.js`. **Don't tighten `default-src`** (for example to `'none'`) without adding `manifest-src 'self'; worker-src 'self'`, or installs and offline mode break. Keep the service worker an external file, never inline. (The CSP fallback rule is from the CSP spec; confirm in DevTools that no violations appear.)

The same generated file also carries the PWA header blocks from doc 04 §4: `/sw.js` with `Cache-Control: no-cache`, the manifest's `Content-Type: application/manifest+json`, and `/assets/*` as immutable. Keep all header blocks together in `scripts/write-csp.mjs` (tested in `tests/unit/write-csp.test.ts`).

The browser never talks to `api.anthropic.com`, `api.github.com` or the TheSportsDB API, so none of them appears in `connect-src`. That is a cheap guard against mistakes. (Team badge **images** load from TheSportsDB's image CDN `r2.thesportsdb.com`, which `img-src` allows. The "never call TheSportsDB from the browser" rule is about the API.) Supabase Realtime is not used in v1, so no `wss://` source is needed.

## 6. Function time limits and how each workload fits

| Workload | Function type | Limit | Fit |
|---|---|---|---|
| `/api/matches` | synchronous | 60 s | Under 1 s (DB read), CDN-cached |
| Deploy log (`deploy-succeeded`) | event-triggered | 60 s **(to verify)** | One insert into `deploy_log` (D16) |
| Match refresh trigger | scheduled | 30 s | Only kicks off the background job |
| Match refresh work | background (`-background` suffix) | 15 min | About 65–90 s of paced calls |
| Agent chat reply | synchronous **streaming** | 60 s, 20 MB | One Claude turn streamed token by token |
| Agent "propose a change" job | background | 15 min | Multi-turn tool loop, 12 min deadline in one run (no pause/continue in v1, ADR 0003). Progress rows in `agent_job_events`, polled. |
| Approve → commit | synchronous | 60 s | A few GitHub API calls |

Background functions return `202` immediately and **cannot return a body**. The client gets results by polling a status endpoint (`agent-job-status`, every 2 s). Supabase Realtime is not used in v1.

## 7. Environments

- **One Supabase project, no staging (D23).** **Deploy Previews and branch deploys are turned off** in Netlify (Site configuration → Build & deploy), because they would talk to the only (production) project. There is no pull-request flow anyway (D2). Turning previews on later needs a separate Supabase project first, and previews never get `ANTHROPIC_API_KEY` or `GITHUB_TOKEN` (§4, D21).
- `main` = production. Agent-approved commits land on `main` (doc 06), so the tests inside `npm run build` gate every deploy (D17). A failing build does not replace the live site.
- Local development and the development session's test runs (D17): `netlify dev` (runs functions and redirects) plus `supabase start` (local Postgres and Auth in Docker), or plain Postgres with `docs/scripts/`. There is no GitHub Actions CI in v1.

### Auth redirect URLs per deploy context (D22)

Supabase Auth redirects only to URLs on its **Redirect URLs** allow-list. When `redirectTo` is missing or not allowed, Auth falls back to the site root if that is allowed, otherwise to the **Site URL** (Supabase docs, via `knowledge/security-engineer/docs/04-supabase-auth-password-oauth.md`). So a missing entry shows up as a login that lands on the home page instead of the reset or return page, with no error. The app builds `redirectTo` from `window.location.origin` plus the route (`/auth/reset` for password reset, `resetPasswordForEmail(email, { redirectTo })`; `/auth/callback` for `signInWithOAuth({ provider: 'google', options: { redirectTo } })`). Set these in the project under Authentication → URL Configuration.

| Where | Supabase project | Site URL | Redirect URLs allow-list |
|---|---|---|---|
| Production (`main`) | the one hosted project (D23) | `https://<production URL>` | **Exact URLs only:** `https://<production URL>/auth/reset` and `https://<production URL>/auth/callback`. No wildcard and **no localhost** (security-engineer ruling, D22). |
| Local `supabase start` | local stack | the local dev origin (`http://localhost:8888` for `netlify dev`) | the localhost entries (`http://localhost:8888/**`, and `http://localhost:5173/**` if Vite runs on its default port), set in `supabase/config.toml` for the local stack only (to verify; supabase-engineer) |

There are no Deploy Previews or branch deploys in v1 (D23), so there are no preview entries.

Rules for the allow-list:
- **Exact URLs** for production routes. Supabase recommends "setting the exact redirect URL path for your site URL in production". Never `https://*.netlify.app/**` or any wildcard that covers other sites on the Netlify domain: a token sent to another site on the same domain is a sign-in hijack.
- **Wildcard syntax (sourced):** `*` does not cross `.` or `/`, and `**` matches anything, including `.` and `/`. Use `*` for a single value such as the PR number. The `https://**--<site>.netlify.app/**` example in Supabase's docs is broader than we need, so we don't use it.
- **No preview wildcard in the hosted project, ever.** If previews are turned on later, they get their own project and wildcard (D23).
- Test each entry with a real sign-up and reset against the local stack, then once on production.

**Google sign-in:** Google's authorized redirect URI is the project's Supabase callback (`https://<project-ref>.supabase.co/auth/v1/callback`). Google's client ID and secret go into the project's Auth → Providers → Google page, and nowhere in Netlify (§4). One provider setup, for the one project (D23). The local stack uses a dummy client (doc 07 §2 C).

## 8. Supabase Auth settings (D22, G9)

Set in the Supabase project's dashboard (the one project, D23), under Authentication. Owner: security-engineer. Sources and quotes: `knowledge/security-engineer/docs/04-supabase-auth-password-oauth.md` (Supabase docs, retrieved 2026-12-13). Values marked **(to verify)** must be checked in the dashboard before launch.

| Setting | v1 value | Why |
|---|---|---|
| Site URL and Redirect URLs | As in §7. Production project: **exact** production URLs only, with no wildcards and no `localhost` entries (local work uses `supabase start`). | Supabase sends tokens only to allow-listed URLs. Supabase's docs recommend "the exact redirect URL path for your site URL in production". |
| Email provider | On. Sign-up open (no invite). | D22 |
| **Confirm email** | **Off** in v1 | D22. An accepted risk (see below). Turn it on before public launch. |
| Minimum password length | **12** characters, with no rules about required character types | No MFA (D5) and no leaked-password check on Free, so length carries the weight. Supabase: "Anything less than 8 characters is not recommended." (NIST SP 800-63B-4 asks for 15 when the password is the only factor; to verify.) The UI says "12 or more characters, a passphrase works". |
| Leaked-password protection (HaveIBeenPwned) | Off: Supabase lists it as "available on the Pro Plan and above" (**to verify** on our plan). Turn it on when the project upgrades. | Credential stuffing |
| Google provider | On. Client ID and secret pasted **only** here (§4, §7). | D22 |
| Manual identity linking | Off (the default, to verify) | We don't offer "link Google to my account" in v1 |
| Custom SMTP | **Not set up in v1 (D23, accepted).** Supabase's built-in email "will refuse to deliver messages to addresses that are not part of the project's team" and is "not meant for production use", so Forgot password works only for team members. Required before public launch; its SMTP password then goes only in the Supabase dashboard, never in Netlify or the repo. | Real users can't reset a forgotten password in v1. Google sign-ins are unaffected. |
| Auth rate limits | Keep the per-IP defaults for sign-up/sign-in (`/signup`, `/recover`, `/user`…) and for the token endpoint (password and refresh). Email sends: Supabase's built-in limit in v1 (no custom SMTP, D23); 30 per hour once custom SMTP is switched on. Keep the per-user password-reset window at its default or longer. Exact defaults: **to verify** (the docs page loads them from config). | IP limits apply to the real fan because the browser calls Supabase directly. Bar Wi-Fi puts many fans behind one IP, so don't lower the token-endpoint limit, which refreshes also use. |

**Reset-password flow (token_hash, not PKCE).** "Forgot password" (`/auth/forgot`) calls `resetPasswordForEmail(email, { redirectTo: origin + '/auth/reset' })`. That call "doesn't reveal whether an account exists", so the UI always says "If that email has an account, we sent a link". The Reset Password email template links straight to our page with a token hash: `<site>/auth/reset?token_hash={{ .TokenHash }}&type=recovery`. Supabase documents this pattern for sign-up (`type=email`); the `recovery` variant and the right URL variable per project are **to verify**. When the user submits the form, `/auth/reset` calls `verifyOtp({ token_hash, type: 'recovery' })`, then `updateUser({ password })`, then `signOut({ scope: 'others' })` so other sessions lose their refresh tokens (to verify whether Supabase already does this on a password change). It then removes the query with `history.replaceState`. Why token_hash: it works in whichever browser opens the email (Mail → Safari, not the installed PWA), where a PKCE link fails without the code verifier. Also, an email scanner that only fetches the link does not use up the token, because nothing is verified until the page's script runs. The page is **network-only**: the service worker never caches `/auth/*` navigations or any `<project-ref>.supabase.co/auth/v1/*` response (doc 04, pwa-engineer). Offline it says a connection is needed. It gets the `/auth/*` headers in §5 and loads no third-party resources. If the reset finishes in Safari, the user logs in again in the PWA.

**Google return (`/auth/callback`).** Create the browser client with `flowType: 'pkce'`, so the return URL carries a one-time `?code=` instead of tokens in the fragment. **To verify on an iPhone:** that the Google round trip started from the installed PWA comes back to the PWA and not to Safari, where the verifier is missing. If it doesn't, fall back to the default implicit flow for OAuth only and record that in doc 04.

**Sign-up and login messages.** Login and forgot-password errors are neutral ("Email or password is wrong"; "If that email has an account…"). With confirmation off, sign-up for a registered email fails visibly, and that can't be hidden (to verify the exact response). For v1 we accept this, and the message is neutral and useful: "We couldn't create that account. If you already have one, log in or reset your password." Never "this email is taken by a Google account".

**Identity linking (same email for password and Google).** Supabase "automatically links identities with the same email address to a single user". To stop pre-account takeover, "it removes any other unconfirmed identities linked to that user". With **Confirm email off**, password sign-ups are probably auto-confirmed (**to verify**), so that protection does not apply. Someone can sign up with another person's email and a password. If that person later uses Continue with Google, Google is linked to the same account and the attacker's password still works. Impact in v1: the shared account sees and edits that user's venues and listings. Mitigations now: (1) before promoting anyone to admin in the SQL editor (D21), check `auth.identities` for that user and refuse if there is an `email` identity the person didn't create; then have them reset the password, which sets a password only they know and (with the `signOut({ scope: 'others' })` above) ends other sessions. (2) The account screen lists "Ways you sign in" from `user.identities` (Password, Google), so a user can spot a password they never set and reset it. (3) Turn confirmation on before public launch.

**Sessions in the browser.** supabase-js keeps the session (access and refresh token) in `localStorage`. Script running on our origin could read it, so XSS is the threat. For v1 that is acceptable, because the XSS defenses are in place: CSP `script-src 'self'`, owner and model text rendered as text or DOMPurify-sanitized (security-guardrails), no `innerHTML` with user data, and no third-party scripts. Log out calls `supabase.auth.signOut()`. Session time-boxing is a paid-plan setting (to verify) and is not used in v1.

**Function auth rule.** See doc 06 §6 "Login gate". Every function that needs a user calls `getUser(token)` and reads `profiles.role` on every request.

**Admin sessions need Google (D23, F7).** `requireAdmin` accepts only an access token whose `amr` claim includes `oauth` (a Google sign-in) from a user with a `google` identity (doc 06 §6), and `is_admin()` in the database must apply the same check before any admin action ships, because admin actions call Supabase directly from the browser (doc 03). The exact `amr` values, and whether they survive a token refresh, are **to verify** in a real project before this is built. An admin who signs in with a password sees "Sign in with Google to open admin pages".

**Accepted risks of D22** (v1, the project lead accepted them on 2026-12-12):
- *Unverified emails:* anyone can register any address, including the pre-account takeover above. Sign-up also reveals whether an email is already registered (to verify).
- *Open sign-up:* anyone can get an `authenticated` token. RLS must never treat "signed in" as "trusted". Owner rights come only from `owns_venue`, and admin rights come only from `profiles.role`, which an `authenticated` user cannot change (doc 03).
- *Spam venues and fake owners:* every new venue is forced to `pending` by `protect_venue_admin_columns` and is invisible to fans until an admin approves it. That limits the harm to the admin's review queue. Google display names and owner text are untrusted and are rendered as text.
- *No password reset for real users (D23):* no custom SMTP in v1.
- Fixes for later (decisions.md Future improvements): custom SMTP and Confirm email on before public launch, CAPTCHA on sign-up, sign-in and reset, and tighter sign-up rate limits.
