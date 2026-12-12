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
│   /api/agent/*                   admin only (doc 06) ─► Claude API, GitHub API │
│   deploy-succeeded (event)       logs each production deploy (D16)             │
│ Blobs: tsdb raw cache, paused agent job state (counters live in Supabase)      │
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
│   ├─ lib/time.ts               ← UTC → America/New_York helpers (doc 02)
│   ├─ lib/supabase.ts           ← createClient(PUBLIC_URL, PUBLISHABLE_KEY)
│   ├─ routes/ (matches, match/:id, owner/*, admin/*, admin/agents)
│   └─ sw.ts                     ← Workbox service worker (doc 04)
├─ public/ (manifest.webmanifest, icons/, screens/)
├─ netlify/functions/
│   ├─ matches.mts
│   ├─ refresh-matches.mts              (scheduled: export const config = { schedule: '0 */6 * * *' }, D3)
│   ├─ refresh-matches-background.mts   (does the slow TheSportsDB calls)
│   ├─ deploy-succeeded.mts             (event function: logs production deploys, D16)
│   ├─ agent-list.mts, agent-chat.mts, agent-job-start.mts, agent-job-background.mts,
│   │  agent-job-status.mts, agent-approve.mts
│   └─ _shared/ (auth.ts, ratelimit.ts, github.ts, allowlist.ts, tsdb.ts)
├─ scripts/ (build-agents.mjs, scan-secrets.mjs, check-architecture.mjs)   ← run by npm run build
├─ supabase/migrations/0001_init.sql    ← SQL from doc 03
├─ supabase/migrations/0002_agent_console.sql  ← SQL from doc 06 §7
├─ supabase/seed.sql                    ← "(Demo)" venues (D9)
├─ tests/ (unit, functions, rls, e2e, fixtures/tsdb)   ← doc 07
└─ netlify.toml                         (no .github/workflows in v1, D17)
```

`netlify.toml` essentials:

```toml
[build]
  command   = "npm run build"        # build-agents → typecheck → vitest → architecture check → vite → secret scan (D17)
  publish   = "dist"
  # D3: skip builds (and deploy credits) when only docs or agent files changed. Exit 0 = skip.
  # It must sit in [build]: Netlify ignores it anywhere else.
  ignore    = "git diff --quiet $CACHED_COMMIT_REF $COMMIT_REF -- . ':(exclude)docs' ':(exclude).claude' ':(exclude)CLAUDE.md' ':(exclude)*.md' ':(exclude)knowledge'"

[functions]
  node_bundler   = "esbuild"
  included_files = ["generated/agents.json", "src/**", "public/**", "docs/**", "tests/**", "index.html"]  # D4: source snapshot for agent jobs

[[redirects]]                        # clean API paths
  from = "/api/*"
  to   = "/.netlify/functions/:splat"
  status = 200

[[redirects]]                        # SPA fallback
  from = "/*"
  to   = "/index.html"
  status = 200
```

(With the modern Functions API you can declare `export const config = { path: '/api/matches' }` in each function instead of the redirect.)

## 3. Main data flows

**Match feed (server → DB → CDN → phone)**
1. Every 6 h (decision D3) the scheduled function `refresh-matches` (30 s limit) calls `refresh-matches-background` and returns.
2. The background function makes about 36 paced TheSportsDB calls (doc 02 §2), saves raw JSON to Blobs and upserts normalized rows into `matches` with the service-role key.
3. `GET /api/matches?from=now&days=10&league=…` reads Supabase and responds with `Netlify-CDN-Cache-Control: public, durable, max-age=300, stale-while-revalidate=3600` and `Netlify-Vary: query=from|days|league`. **It reads only those three parameters and ignores all others (D21)**: `from` must be `now` (anything else → `now`), `days` an integer 1–14 (else 10), `league` one of the configured league IDs (else all). Because the cache key uses only those three, a stranger adding random parameters gets the cached answer and doesn't run the function.
4. The phone's service worker caches it stale-while-revalidate. The UI groups it by Eastern-time day.

**Fan picks a match**
1. The fan opens a match and, if they want, picks a city (default "All cities", D18). The app never asks for location.
2. The browser calls `supabase.rpc('venues_for_match', { p_match, p_city })` directly. There is no function in between (D15, [ADR 0001](adr/0001-venues-read-direct-rpc.md)).
3. The cards render, Featured first. Directions use address deep links (doc 03).

**Owner lists a match**
1. The owner signs in (Supabase Auth, email magic link) and creates a venue. The trigger forces `pending` and promotes the user's role to `owner`.
2. The owner picks a match from `matches` and does `insert into venue_matches`. RLS checks `owns_venue(venue_id)`.

**Admin**
1. Approve: `update venues set status='approved'` (allowed only for admins by the trigger and policy).
2. Feature: `rpc('admin_set_featured', { p_venue, p_featured: true, p_until })`.

## 4. Environment variables

Set in Netlify → Site configuration → Environment variables. Mark secrets as **secret** values and give them the **Functions** scope only, so they are not exposed to the build output.

| Variable | Used by | Secret? | Notes |
|---|---|---|---|
| `PUBLIC_SUPABASE_URL` | browser + functions | no | The prefix depends on the bundler (`VITE_` for Vite). Only non-secret values may carry it. |
| `PUBLIC_SUPABASE_PUBLISHABLE_KEY` | browser | no | Anon / publishable key. RLS protects the data. |
| `SUPABASE_SERVICE_ROLE_KEY` | functions | **yes** | Bypasses RLS. Used only by functions: `refresh-matches-background`, `deploy-succeeded`, `requireAdmin` (role lookup), the rate-limit counters and the agent functions. Never in the browser. |
| `TSDB_KEY` | functions | no | `123` for now. A premium key later. |
| `ANTHROPIC_API_KEY` | `agent-chat`, `agent-job-background` | **yes** | **Not set in v1 (D20).** When added: Production context only (D21). doc 06 |
| `GITHUB_TOKEN` | agent-approve **only** | **yes** | One fine-grained PAT: this repo only, Contents read/write (D4). **Not set in v1 (D20).** When added: Production context only (D21). |
| `GITHUB_REPO` | agent functions | no | `truesaco/WatchParty` |
| `INTERNAL_JOB_SECRET` | `refresh-matches`, `agent-job-start` and their background functions | **yes** | Shared secret on the internal call that starts a background function |

**Deploy contexts (D21):** `ANTHROPIC_API_KEY` and `GITHUB_TOKEN` have a value only in **Production**. Deploy Previews and branch deploys get no value, so the Agent Console is off there and code on a branch can't spend Claude credits or push to `main`. `SUPABASE_SERVICE_ROLE_KEY` and the public Supabase values use the **staging** project's values outside Production. `INTERNAL_JOB_SECRET` has a different value in each context. No secret gets the Builds scope. (To verify: Netlify's setting for Deploy Previews of pull requests from forks; keep fork previews off or without secrets.)

**Rule:** a variable whose name carries the bundler's public prefix (`VITE_`, `PUBLIC_`, `NEXT_PUBLIC_` …) is compiled into JavaScript that anyone can read. Secrets must never carry one. `npm run build` runs a secret scan that fails the build if `dist/` contains `sk-ant-`, `github_pat_`, `ghp_` or the service-role JWT.

## 5. Security headers (all pages)

```toml
[[headers]]
  for = "/*"
  [headers.values]
    Content-Security-Policy = "default-src 'self'; img-src 'self' https://r2.thesportsdb.com https://*.supabase.co data:; connect-src 'self' https://*.supabase.co; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'self'"
    Referrer-Policy = "strict-origin-when-cross-origin"
    X-Content-Type-Options = "nosniff"
    Permissions-Policy = "geolocation=(), camera=(), microphone=()"   # no location in v1 (D18)
```

There is deliberately no `manifest-src` or `worker-src`: both fall back to `default-src 'self'`, which allows our same-origin `/manifest.webmanifest` and `/sw.js`. **Don't tighten `default-src`** (for example to `'none'`) without adding `manifest-src 'self'; worker-src 'self'`, or installs and offline mode break. Keep the service worker an external file, never inline. (The CSP fallback rule is from the CSP spec; confirm in DevTools that no violations appear.)

The same `netlify.toml` also carries the PWA header blocks from doc 04 §4: `/sw.js` with `Cache-Control: no-cache`, the manifest's `Content-Type: application/manifest+json`, and `/assets/*` as immutable. Keep all header blocks together in that one file.

The browser never talks to `api.anthropic.com`, `api.github.com` or the TheSportsDB API, so none of them appears in `connect-src`. That is a cheap guard against mistakes. (Team badge **images** load from TheSportsDB's image CDN `r2.thesportsdb.com`, which `img-src` allows. The "never call TheSportsDB from the browser" rule is about the API.) Supabase Realtime is not used in v1, so no `wss://` source is needed.

## 6. Function time limits and how each workload fits

| Workload | Function type | Limit | Fit |
|---|---|---|---|
| `/api/matches` | synchronous | 60 s | Under 1 s (DB read), CDN-cached |
| Deploy log (`deploy-succeeded`) | event-triggered | 60 s **(to verify)** | One insert into `deploy_log` (D16) |
| Match refresh trigger | scheduled | 30 s | Only kicks off the background job |
| Match refresh work | background (`-background` suffix) | 15 min | About 65–90 s of paced calls |
| Agent chat reply | synchronous **streaming** | 60 s, 20 MB | One Claude turn streamed token by token |
| Agent "propose a change" job | background | 15 min | Multi-turn tool loop. Progress saved to Blobs or Supabase and polled. |
| Approve → commit | synchronous | 60 s | A few GitHub API calls |

Background functions return `202` immediately and **cannot return a body**. The client gets results by polling a status endpoint (`agent-job-status`, every 2 s). Supabase Realtime is not used in v1.

## 7. Environments

- **Deploy Previews** for every PR (Netlify default) should point at a **separate Supabase project** (staging), so test data never touches production. Netlify supports different variable values per deploy context. Previews and branch deploys never get `ANTHROPIC_API_KEY` or `GITHUB_TOKEN` (§4, D21).
- `main` = production. Agent-approved commits land on `main` (doc 06), so the tests inside `npm run build` gate every deploy (D17). A failing build does not replace the live site.
- Local development and the development session's test runs (D17): `netlify dev` (runs functions and redirects) plus `supabase start` (local Postgres and Auth in Docker), or plain Postgres with `docs/scripts/`. There is no GitHub Actions CI in v1.
