---
name: netlify-platform
description: Netlify for WatchParty on the Free plan. Function types and time limits (sync, streaming, background, scheduled), CDN caching with durable/stale-while-revalidate, Netlify Blobs, netlify.toml, environment variables and scopes, deploy contexts, the build-ignore rule and the 300-credit monthly budget. Use for any build, deploy, function config or hosting work.
---

# Netlify platform (details: `docs/05-architecture.md`, decision D3)

## Free plan budget (hard limit: if exceeded, **every site is paused**)
- 300 credits/month. **15 per production deploy**, 2 per 10k web requests, 20 per GB of bandwidth, about 10 per GB-hour of function compute.
- Budget: **max 10 production deploys/month**, match refresh every 6 h, agent jobs ≤ 12 min.
- `netlify.toml` `[build] ignore` skips builds when only `docs/`, `.claude/`, `knowledge/`, `supabase/`, `CLAUDE.md` or `*.md` changed (exit 0 = skip).
- Count **every** production deploy (D16): the `deploy-succeeded` event function writes a `deploy_log` row in Supabase. `agent-approve` stops at 8 deploys (80%).
- Check credit usage weekly. Above 80% of 300, an admin sets the month's `credits_over_80` flag, which stops approvals until the next cycle.
- Don't rely on Netlify's function rate-limit rules. Limits live in our code (Supabase counters).

## Function types (all available on Free)
| Type | Limit | WatchParty use |
|---|---|---|
| Synchronous | 60 s | `/api/matches`, `agent-approve`, job start and status (there is no venues function, D15) |
| Streaming (`ReadableStream` response) | 60 s, 20 MB | `agent-chat` (SSE) |
| Background (`-background` filename suffix) | 15 min, client gets `202` and no body | `refresh-matches-background`, `agent-job-background` |
| Scheduled (`export const config = { schedule: '0 */6 * * *' }`) | 30 s, published deploys only | `refresh-matches`, which only triggers the background function |
| Event-triggered (file named after the event) | **(to verify)** on Free | `deploy-succeeded`: one `deploy_log` row per production deploy (D16) |

Modern syntax: `export default async (req: Request, context: Context) => Response` and `export const config = { path: '/api/...' }`. Use `context.waitUntil` for small follow-up work.

## Caching
```
Netlify-CDN-Cache-Control: public, durable, max-age=300, stale-while-revalidate=3600   # /api/matches
Cache-Control: public, max-age=60
```
`durable` shares the cached function response across edge nodes. Per-user or admin responses get `Cache-Control: no-store`. Cache tags and purge after a refresh are marked **(to verify)** in the docs.

## Blobs
`import { getStore } from '@netlify/blobs'`. Stores: `tsdb` (raw API responses), `agent-jobs` (paused job state). Blobs are not atomic counters: use Supabase for counters.

## netlify.toml essentials
`[build] command = "npm run build"` (tests run first, so a failure means no deploy), `publish = "dist"`, the `ignore` rule above, `[functions] included_files` = `generated/agents.json` + the allow-listed source snapshot (D4), redirects (SPA fallback only: functions declare `config.path`). **No headers in `netlify.toml` (ADR 0002):** `scripts/write-csp.mjs` writes every header (CSP from `VITE_SUPABASE_URL`, `sw.js` no-cache, `/assets/*` immutable, `/auth/*` no-store + no-referrer, the other security headers) into `dist/_headers`. Which Referrer-Policy wins on `/auth/*` and the deploy-preview behaviour are **to verify** (`knowledge/netlify-engineer/docs/04-headers-csp-and-auth-routes.md`).

## Environment variables
Mark secrets as **secret** and give them the **Functions** scope: `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`, `GITHUB_TOKEN` (agent-approve only), `INTERNAL_JOB_SECRET`. Public values only may carry the bundler's public prefix: `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (Builds scope, not secret). Functions read `SUPABASE_URL` (no prefix, Functions scope). Google's OAuth client secret is not in Netlify at all: it lives only in the Supabase dashboard (D22). One Supabase project, no staging; Deploy Previews and branch deploys are off in v1 (D23). `ANTHROPIC_API_KEY` and `GITHUB_TOKEN` get a value in the **Production** context only, and in v1 they aren't set at all (D20, D21). No secret gets the Builds scope. `/api/matches` sends `Netlify-Vary: query=from|days|league` and ignores other parameters (D21).

## Rollback
A failing build never replaces the live deploy. To roll back, publish the previous deploy in the Netlify UI. Netlify's credits page: "Failed deploys and rolling back a production deploy to a previous production deploy does not consume credits" (see `knowledge/netlify-engineer/docs/02-credits-and-free-plan.md`), so a rollback does not use the D3 deploy budget.
