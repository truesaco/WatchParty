# WatchParty

A mobile-first PWA for soccer fans in South Florida. A fan picks an upcoming match (EPL, UCL, La Liga, MLS, Liga 1 Peru, national teams) and sees the bars in their city showing it, with sound on or off, specials and directions. Bars list the matches they show and can buy a Featured spot, which the admin switches on by hand in v1. No payments.

Architecture: a static front end (Vite + Preact) on Netlify, Netlify Functions for the TheSportsDB refresh and admin/agent work, and Supabase for Auth and Postgres. No other servers (D1).

Binding decisions: [docs/decisions.md](docs/decisions.md). Start at [docs/README.md](docs/README.md). Headers: [ADR 0002](docs/adr/0002-all-headers-in-generated-headers-file.md).

## Local development

Requirements: Node 22.12 or later, npm. Docker only if you run the local Supabase stack.

```bash
npm ci
cp .env.example .env.local     # fill in VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (never commit it)
npm run dev                    # Vite dev server
npm run build                  # the full gate: build-agents, tsc, vitest, architecture check, vite build, write-csp, secret scan
npm run preview                # serves dist/ (no _headers, no functions)
npx netlify-cli@latest dev     # functions and redirects; reads the Functions variables from your local env
```

- Local data: `supabase start` runs a local stack at `http://127.0.0.1:54321`. Use it for development and tests. Do not create test users on the hosted project (D23).
- Tests never call TheSportsDB, Claude, GitHub or the hosted Supabase project. Mock them.
- TheSportsDB: free key `123`, at least 2.1 s between calls. Only `refresh-matches-background` calls it.
- SQL tests (`docs/scripts/`) run on plain Postgres 16. Playwright with axe and Lighthouse run in the development session before a push (D17). There is no CI in v1.

## Environment variables

Set them in Netlify: Site configuration → Environment variables. Give each one the scope and deploy context shown. **Production context only** in v1 (D21, D23). Mark secrets as secret.

| Variable | Scope | Secret | Used by |
|---|---|---|---|
| `VITE_SUPABASE_URL` | Builds | no | browser; `write-csp` (the CSP host) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Builds | no | browser (publishable key only) |
| `SUPABASE_URL` | Functions | no | all functions (same project as `VITE_SUPABASE_URL`) |
| `SUPABASE_PUBLISHABLE_KEY` | Functions | no | `/api/matches` (public read, RLS). Required. A `sb_secret_` or service-role value makes it answer 500. |
| `SUPABASE_SERVICE_ROLE_KEY` | Functions | **yes** | refresh, `deploy-succeeded`, admin checks, agent functions |
| `INTERNAL_JOB_SECRET` | Functions | **yes** | `refresh-matches` → background function |
| `TSDB_KEY` | Functions | no | `123` (free key, D7) |
| `GITHUB_REPO` | Functions | no | `truesaco/WatchParty` |
| `SITE_ID` | Functions | no | `deploy-succeeded`: the site's ID (Site configuration → General). Set it explicitly. If it is missing, no deploy is counted and Approve falls back to approvals (D24). |
| `ANTHROPIC_API_KEY` | Functions, Production | **yes** | **Unset in v1** (D20). See "Turn on the paid keys later". |
| `GITHUB_TOKEN` | Functions, Production | **yes** | **Unset in v1** (D20, D4). See "Turn on the paid keys later". |

- No secret gets the Builds scope. `npm run build` fails if a secret pattern shows up in `dist/`.
- The Google client secret and the SMTP password are not in Netlify. They live only in the Supabase dashboard (D22).
- `refresh-matches` (scheduled) needs the site address. It reads `context.site.url`, then `URL`, then `DEPLOY_URL`. If none is set, it logs the problem and does nothing. Confirm that `context.site.url` is present on a scheduled run (to verify: Netlify docs were not reachable when this was written). Use Run now in the Functions UI to test it.

## Deploy steps (first time)

Each step is needed. The first build of a new site is a production deploy and costs 15 credits (D3), so finish steps 1–5 before the first build.

1. **Create the site.** Netlify → Add new site → Import from Git → `truesaco/WatchParty`, branch `main`. Keep the build settings from `netlify.toml` (command `npm run build`, publish `dist`, Node 22). Stay on the Free plan (D3).
2. **Set the environment variables** from the table above, Production context only. Secrets as secret, Functions scope.
3. **Turn off Deploy Previews and branch deploys** (Site configuration → Build & deploy → Deploy contexts, labels may differ slightly: deploy previews "None", branch deploys "None") (D23). Keep "Deploy only the production branch" if it is offered. `netlify.toml` cannot switch these off in a sourced way; the dashboard is the control. A preview build cannot reach the hosted project anyway: `VITE_*` is Production-only, so `write-csp` fails closed and the build stops.
4. **Supabase Auth URLs** (Authentication → URL Configuration, production project): Site URL `https://<your-site>.netlify.app` (or the custom domain). Redirect URLs, exact, no wildcards and no localhost: `https://<your-site>/auth/reset` and `https://<your-site>/auth/callback` (D22).
5. **Google sign-in** (Authentication → Providers → Google). In Google Cloud, create an OAuth client with the authorized redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`. Paste the client ID and secret into the Supabase dashboard only (D22).
6. **Apply the migrations** in order to the hosted project, from `supabase/migrations/`: `20261212000000_auth_profiles_roles.sql`, `20261212000001_agent_console.sql`, then the later `20261213…` files. Use the SQL editor or the Supabase CLI. Migrations never change `dist/`, so they cost no credits.
7. **Promote the first admin** by hand. The admin needs a Google identity (D23), so sign in with Google first. Then open `supabase/manual/promote-admin.sql` in the SQL editor, type the address there only (never save it into the repo), check the identities, and change the last line to `commit;`. This is the only way to make an admin (D21, D22).
8. **Optional demo seed.** Run `supabase/manual/seed-demo-venues.sql` in the SQL editor. Demo venues are labeled "(Demo)" (D9).
9. **First production deploy.** Push or publish once with a real change, batched so it costs one deploy (D3). Then check the response headers, which all come from `dist/_headers` (ADR 0002): `curl -sI https://<your-site>/` must show one CSP with the project host, and `curl -sI https://<your-site>/auth/reset` must show `Cache-Control: no-store` and `Referrer-Policy: no-referrer` (to verify, see `knowledge/netlify-engineer/docs/04-headers-csp-and-auth-routes.md`). Also check that `/api/matches` answers 200 and that the SPA route `/match/x` returns the app shell.
10. **Turn on the deploy log check.** In SQL: `select deploy_id, context, created_at from public.deploy_log order by created_at desc;` should show one `production` row for the deploy you just made. Then have an admin set `deploy_log_verified` (Agent Console, or `select public.admin_set_deploy_log_verified(true);` as the admin). Until then the console says "Counting approvals only: deploy log not verified" (D24). If no row appears, check the `deploy-succeeded` function log in Netlify and `SITE_ID`. The payload shape and the event delivery on Free are to verify on this deploy.

## Credit budget and rollback (D3, D16)

- Free plan: 300 credits a month, a hard limit. At zero, every site is paused.
- A production deploy costs 15 credits. **Budget: 10 production deploys a month.** Every real production deploy counts, human pushes too (D16).
- Agent Console Approve stops at **8 deploys** (80%) and when an admin has set `credits_over_80` for the month (D16).
- Check usage in Netlify billing every week. If it passes 80% of 300 (240 credits), an admin sets `credits_over_80` and the team batches app changes. Docs-only commits skip the build (`[build] ignore`) and cost nothing.
- **Rollback is free.** Failed deploys and rollbacks to a previous production deploy do not use credits. Deploys → pick the last good deploy → Publish deploy. Do this before any fix.
- Checklist before pushing app changes: count this month's deploys (`deploys_this_month`, or the Agent Console "deploys left"), batch the commits, and push once.

## Turn on the paid keys later (D20, D23)

1. Set the monthly spend limit in the Anthropic Console first (D6).
2. Add `ANTHROPIC_API_KEY` as a secret, Functions scope, Production context only (D21).
3. `GITHUB_TOKEN` only after D23 item 4 is done (close the test and config gap for agents). Then add a fine-grained token for `truesaco/WatchParty` only, with Contents read and write and no Workflows, with an expiry date (D4). Production context only.
4. Redeploy. New values reach functions only on a new deploy, and that deploy counts toward the 10 (D20).
