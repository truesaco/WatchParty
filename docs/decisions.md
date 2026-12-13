# Decision log

Decisions made by the project lead. Newer entries override anything older in the other docs. Agents must follow this file. If a doc disagrees with it, fix the doc.

## D1 — Platform (2026-12-12)
WatchParty is a PWA on Netlify. It has a static front end, Netlify Functions for the TheSportsDB, Claude and GitHub calls, Supabase for login and venue data, and **no other servers**.

## D2 — Approve commits straight to `main` (2026-12-12)
When the admin clicks **Approve** in the Agent Console, the proposal is committed atomically to `main`. That triggers a Netlify production deploy. No branch or pull-request step in v1. (The branch + PR flow in doc 06 §5 stays documented as a later option.)

## D3 — Netlify Free plan (2026-12-12)
Stay on the Free plan. What that means (Netlify docs, checked 2026-12-12):

- Background functions (15 min), scheduled functions (30 s), streaming and synchronous functions (60 s) **are available on Free**.
- Free includes **300 credits per month with a hard limit**. When credits run out, **every site on the team is paused** ("Site not available") and no new production deploys are possible until the next billing cycle.
- Credit costs: **15 per production deploy**, 2 per 10,000 web requests, 20 per GB of bandwidth, and functions compute per GB-hour (10 credits per GB-hour in the docs; plan with 10).
- Netlify's code-based function rate-limit rules are **not** relied on. Rate limits are enforced in our own code (Supabase counters).

Monthly credit budget (all agents must respect it):

| Item | Assumption | Credits |
|---|---|---|
| Production deploys | **max 10 per month** (Agent Console approvals + human pushes that change the app) | 150 |
| Match refresh | every 6 h, about 65–90 s of paced calls each (budgeted as 2 min), 1 GB | about 40 |
| Agent jobs and chat | about 20 jobs × 5 min | about 20 |
| Web requests | about 150,000 | about 30 |
| Bandwidth | about 1 GB (team badges load from TheSportsDB's CDN, not ours) | about 20 |
| **Total** | | **about 260 of 300** |

This table is the first estimate. The measured model in D13 (`knowledge/netlify-engineer/examples/03-credit-budget.mjs`) gives **about 248**, and that is the number to plan with.

Rules that follow from it:
1. Every real production deploy is counted, and `agent-approve` stops at 80% of the budget. See **D16**, which replaces the earlier "10 approvals" rule. Batch app changes into as few commits as possible.
2. `netlify.toml` has an `ignore` command **in the `[build]` section** (it does nothing anywhere else), so commits that only touch `docs/`, `.claude/`, `knowledge/`, `supabase/`, `CLAUDE.md` or `*.md` **do not build or deploy**. (`supabase/` added by D23: migrations and manual scripts are applied by hand in Supabase and never change `dist/`.) They cost no deploy credits.
3. Match refresh runs every **6 hours** (not 3), and agent jobs keep the 12-minute cap.
4. Check credit usage in the Netlify dashboard weekly. If usage passes 80% of the 300 credits, stop approvals until the next cycle (D16).

## D4 — One GitHub token, used only on Approve (2026-12-12)
A single **fine-grained personal access token**, limited to `truesaco/WatchParty`, with **Contents: Read and write** (Metadata read is automatic) and nothing else (no Workflows permission). It is stored as the `GITHUB_TOKEN` environment variable (secret, Functions scope) and **used only server-side by `agent-approve` when the admin clicks Approve**: to check for conflicts and to commit.

Consequence: agent jobs do **not** call GitHub. To read the code, they use a snapshot of the allow-listed source files bundled into the functions at build time (`[functions] included_files`). That snapshot is the code of the current production deploy. At Approve time, `agent-approve` uses the token to check that the files have not changed on `main` since then (stale check).

## D5 — No two-factor sign-in in v1 (2026-12-12)
The Agent Console requires a signed-in Supabase user with `role = 'admin'`. **MFA (TOTP, `aal2`) is a future improvement**, tracked in [Future improvements](#future-improvements).

## D6 — Keep the path allow-list and spend limits (2026-12-12)
The allow-list and deny-list in doc 06 §6 stay as written, with the two extra deny entries from D19. So do the per-admin quotas, the Anthropic Console monthly spend limit, the `max_tokens` and tool-call caps, and the Netlify deploy budget (D3).

## D7 — TheSportsDB free key in v1 (2026-12-12)
Use the free key `123` for this version. A **paid TheSportsDB key is a production cost** to budget before public launch (higher limits, v2 API, full result lists). It is listed in [Production costs](#production-costs).

## D8 — Admin can add a match by hand (2026-12-12)
Keep the manual add-a-match option for the admin (`matches.source = 'manual'`, ID `manual-<uuid>`). It covers friendlies, qualifiers and playoff games the free key misses.

## D9 — Demo venues (2026-12-12)
Demo or seed venues use **made-up names** and are **labeled Demo**: the `venues.is_demo` column is `true`, the name ends with " (Demo)", and the UI shows a "Demo" badge. Never use real bar names, real logos or real addresses of existing businesses for demo data. Demo venues use approximate public locations (for example, a neighborhood center), and they are removed or hidden before public launch.

## D10 — Agent name and personality live in the body (2026-12-12)
Each agent file in `.claude/agents/` keeps only Claude Code's fields in its frontmatter (`name`, `description`, `tools`, `disallowedTools`, `model`, `skills`, `color`). The agent's **display name and personality are written in the body**:

```markdown
# Sable — UI designer (Apple Liquid Glass)

**Personality:** Visual craftsperson. Loves light, depth and restraint. Legibility beats effects.
```

The Agent Console build script reads the first `# ` heading as the display name and the `**Personality:**` line as the personality.

## D11 — 12 shared skills, agents wired with `skills:` (2026-12-12)
The 34 fine-grained skills in the first roster were merged into **12 shared project skills** in `.claude/skills/<name>/SKILL.md`. Each agent preloads its skills with the `skills:` frontmatter field. See [expert-roster.md](expert-roster.md).

## D12 — The orchestrator runs the team (2026-12-12)
Start a team session with `claude --agent orchestrator`. The orchestrator then runs as the main thread and starts experts as subagents, **in parallel** when the tasks are independent. Experts cannot start other agents (`disallowedTools: Agent`). They **hand work to each other through the orchestrator** by ending with a hand-off note. See [CLAUDE.md](../CLAUDE.md).

## D13 — Public data is read without a function call per request (2026-12-12)
Public data (matches and venues) is read **straight from Supabase** with the publishable key, protected by RLS, or from **CDN-cached responses**. It is **not** read through a Netlify Function on every request. The reason is the Free plan's 300-credit cap (D3). Function compute costs 10 credits per GB-hour. A measured model of v1 traffic (`knowledge/netlify-engineer/examples/03-credit-budget.mjs`) puts uncached function reads at about 312 credits a month, which would pause the site. Direct and cached reads come to about 248. Netlify Functions are kept for work that needs a secret or a third party: the TheSportsDB refresh, the Claude API, the GitHub commit on Approve, and admin actions.

## D14 — Agent models and names (2026-12-12)
Each agent's model is set in its `model:` field. The rule:
- `opus` for hard reasoning and costly mistakes: orchestrator, software-architect, security-engineer, agent-console-engineer.
- `sonnet` for strong everyday engineering and design.
- `haiku` for small, well-defined jobs.

Each agent has a first name and a personality in its file body (D10). The full list is in `docs/agent-brains.md`.

## D15 — Fans read venues with a direct database call, not a function (2026-12-12)
There is **no `venues-for-match` Netlify Function**. The browser calls the `venues_for_match` database function directly with supabase-js and the publishable key: `supabase.rpc('venues_for_match', { p_match, p_city })`. RLS still applies, because the database function is `security invoker`. This follows from D13: the answer changes with each fan's filter, so a CDN cache would rarely help, and a function per request costs credits. The service worker does **not** cache this call (Supabase calls are network-only, doc 04). Full reasoning: [ADR 0001](adr/0001-venues-read-direct-rpc.md).

## D16 — Count every production deploy; Approve stops at 80% (2026-12-12)
The deploy budget (D3: 10 production deploys a month) counts **every real production deploy**, not only Agent Console approvals. Human pushes to `main` that change the app count too. Docs-only commits are skipped by the build `ignore` rule, so they never deploy and never count.

- A Netlify event function, `netlify/functions/deploy-succeeded.mts`, runs after each successful deploy. For production deploys only, it inserts one row into `public.deploy_log` (primary key = the Netlify deploy ID, so a repeated event is not counted twice). It uses the service-role key. **(To verify: that event functions run on the Free plan, the payload fields, and how to check the request really comes from Netlify.)**
- `agent-approve` counts this calendar month's rows in `deploy_log` (Eastern time) and **refuses to commit at 8 or more**, which is 80% of the 10-deploy budget. The last 2 deploys are kept for human fixes and rollbacks.
- `agent-approve` also refuses when an admin has marked the month as over 80% of the 300 credits (the weekly dashboard check in D3 rule 4), stored as a flag in Supabase.
- The console shows "deploys left this month" from the same count. Humans check it before pushing app changes.

## D17 — No GitHub Actions CI in v1 (2026-12-12)
v1 has **no `.github/workflows/`**. Tests run in two places:

1. **The Netlify build.** `npm run build` runs: build-agents → lint/typecheck → Vitest (unit and function tests with mocks) → the architecture check → Vite → the secret scan of `dist/`. A failure stops the deploy, and the previous deploy stays live. This is the only gate for Agent Console commits.
2. **The development session.** Whoever builds a change (a Claude Code team session or a person) runs the slower suites **before** pushing app changes to `main`: the pgTAP/RLS tests on a local database (`supabase start` + `supabase test db`, or plain Postgres with the scripts in `docs/scripts/`), Playwright mobile end-to-end with axe, and Lighthouse. `qa-engineer` records the results in the hand-off note. No pass, no push.

Agents in the console cannot change `supabase/**`, so the RLS tests are not needed for their commits. A GitHub Actions CI is a [future improvement](#future-improvements).

## D18 — No PostGIS in v1: venues are filtered by city (2026-12-12)
**Superseded by D25 (2026-12-13).** The text below is kept for history. The city filter stays; location, coordinates and distance sorting are now allowed as D25 describes. v1 did not use PostGIS, location columns, distance sorting or the browser's geolocation.

- `venues.city` is the filter. A fan picks a city (Miami, Fort Lauderdale, Doral …) from a list built from the approved venues. "All cities" is the default.
- `venues_for_match(p_match, p_city)` returns the approved venues showing that match, **Featured first, then by name**.
- Directions links use the address text (`destination=` / `daddr=` with the URL-encoded "address, city, FL"), so no coordinates are stored.
- The app never asks for location. `Permissions-Policy` sets `geolocation=()`.
- "Bars near me" with PostGIS and distance sorting is a [future improvement](#future-improvements).

## D19 — Agents cannot edit the decision log or the docs scripts (2026-12-12)
The Agent Console deny-list (doc 06 §6) adds `docs/decisions.md` and `docs/scripts/**`. Reason: `docs/**` is allow-listed, docs-only commits skip the build (so no tests or secret scan run on them), the decision log is binding, and people are told to run the scripts in `docs/scripts/`. Only a human changes these files, with the project lead's approval for `docs/decisions.md`.

## D20 — v1 runs without the Claude key and the GitHub token (2026-12-12)
To keep v1 free, production has **no `ANTHROPIC_API_KEY` and no `GITHUB_TOKEN`**. The Agent Console is built and tested (with mocks), but its chat, jobs and Approve are **off** until the keys are added.

- The admin (signed in with Google, D23) can still open `/admin/agents` and see the agent list (from `generated/agents.json`, no API call).
- `agent-chat` and `agent-job-start` run `requireAdmin` first, then return `503 {"error":"agent_console_disabled"}` when `ANTHROPIC_API_KEY` is missing. They make no Claude call and use no quota.
- `agent-approve` runs `requireAdmin` first, then returns the same 503 when `GITHUB_TOKEN` is missing, before the deploy-budget check or any GitHub call.
- The agent-list response includes `features: { chat, approve }`, two booleans computed from whether each key is set (never the values). The UI shows "Chat is off: no Claude API key" and a disabled Approve button.
- **Condition for `GITHUB_TOKEN`:** D23 item 4 must be done first.
- **To turn it on:** first set the monthly spend limit in the Anthropic Console (D6). Then add the keys in Netlify as secret values, Functions scope, **Production context only** (D21). Then redeploy, because new env values reach functions only on a new deploy. That redeploy counts against the D3 budget.

## D21 — v1 security quick fixes (2026-12-12)
From the security review of 2026-12-12. Each one is in the build checklist of the doc named.

1. **Keys only in Production.** `ANTHROPIC_API_KEY` and `GITHUB_TOKEN` (once added, D20) get a value only in the **Production** deploy context. Deploy Previews and branch deploys get none, so the console is off there. (D23: previews and branch deploys are off in v1, and there is no staging project.) No secret ever gets the Builds scope. Doc 05 §4 and §7.
2. **Venue websites must be `http(s)://`.** A database check rejects `javascript:` and every other scheme. The front end also renders a link only when the URL's protocol is `http:` or `https:`. Doc 03.
3. **`/api/matches` ignores unknown query parameters.** It reads only `from`, `days` and `league`, falls back to the defaults on bad values, and sends `Netlify-Vary: query=from|days|league`, so extra parameters can't skip the CDN cache and spend function credits. Doc 05 §3.
4. **Admins are made only in the SQL editor.** `admin_set_role` refuses to grant the `admin` role or change an existing admin's role, so a hijacked admin session can't add a lasting second admin or demote the real one. Doc 03.

## D22 — Email + password and Google sign-in (2026-12-12)
Supabase Auth with **email + password** (sign up, log in, log out, forgot/reset) and **Continue with Google** (`signInWithOAuth({ provider: 'google' })`) replaces magic link. Screens and copy: doc 08. Settings: doc 05 §7–§8. SQL: `supabase/migrations/`.

- Anyone can sign up, with no invite. **Confirm email is off in v1.** Accepted risks: unverified emails, pre-account takeover through Supabase's automatic identity linking (someone registers a victim's email with a password before the victim signs in with Google), open sign-up, and spam venues. Every new venue stays `pending` until an admin approves it. `supabase/manual/promote-admin.sql` checks a user's sign-in identities before making them admin.
- Roles stay `fan` (default), `owner` (after creating a venue) and `admin`. Users read only their own profile (admins read all) and can never change their role. Admins are made only in the SQL editor (D21).
- Every Netlify Function that acts for a user verifies `Authorization: Bearer <access token>` with `auth.getUser(token)` and reads `profiles.role` on **every request** (401/403, `Cache-Control: no-store`). Exceptions: the public `/api/matches`; `refresh-matches`, `refresh-matches-background` and `agent-job-background` (`INTERNAL_JOB_SECRET`); the `deploy-succeeded` event.
- The browser holds only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. The Google client secret and the custom SMTP password live only in the Supabase dashboard.
- Settings: minimum password length 12; no custom SMTP in v1 (D23: forgot-password emails reach only project team members, accepted); exact production redirect URLs (no localhost or wildcards in the production project); reset by `token_hash` link on `/auth/reset`, which is never cached, and other sessions are signed out after a reset.

## D23 — Admin needs Google, one Supabase project, token condition (2026-12-13)
Project lead answers to the D22 security review.

1. **Admin pages need a Google sign-in (F7).** Only a session that was signed in with Continue with Google reaches `/admin/*`, the Agents page and admin actions. A password session of an admin account is treated as a non-admin (403 in functions, "Sign in with Google to open admin pages" in the UI). Admins therefore get Google's 2-Step Verification instead of an app password (D5 still has no MFA in the app). Enforced in `requireAdmin` (doc 06 §6) and, before any admin action ships, in the database's `is_admin()` (doc 03), because admin actions call Supabase directly. The admin account must have a Google identity before promotion.
2. **One Supabase project, no staging.** Production is the only hosted project. Local development and tests use the local `supabase start` stack. **Deploy Previews and branch deploys are off in Netlify in v1** (there is no pull-request flow, D2), so nothing but production ever talks to the hosted project. Turning previews on later needs a separate project first.
3. **Build skip rule covers `supabase/`** (D3 rule 2 and CLAUDE.md updated).
4. **Condition for ever adding `GITHUB_TOKEN` (D20):** first close the build-time test gap. Tests run inside `npm run build` before deploy, so an approved agent change to a test or config file could alter the build output or the functions' guardrails. Before the token is added: deny `tests/**`, `**/*.test.*`, `**/*.spec.*`, `**/__tests__/**` and `**/*.config.*` to agents (changing D6/D19), restrict Vitest's `include` to `tests/**`, and make `vite.config`/`vitest.config` import nothing from `src/`. Until then the GitHub token stays unset.
5. **Forgot-password email limitation accepted for v1.** No custom SMTP: Supabase's built-in email reaches only project team members, so real users who forget a password cannot reset it in v1. Google sign-ins are unaffected. Custom SMTP is required before public launch.

## D24 — Deploy count: deploy log, with approvals as the fallback (2026-12-13)
Project lead instruction for the v1 build. Whether the `deploy-succeeded` event function runs on the Free plan (and how to prove a call came from Netlify) can only be checked once a Netlify site is linked, so the budget check must stay safe if it never fires.

1. `deploys_this_month()` returns the **larger** of (a) this month's `deploy_log` rows (Eastern time) and (b) this month's `agent_proposals` with status `committed`. If the event never arrives, approvals are still counted; if it does, human pushes are counted too. `agent-approve` keeps its stop at **8** (D16).
2. `deploy_budget.deploy_log_verified` (admin flag, default false) records that a real production deploy produced a `deploy_log` row. Until it is true, the console says "Counting approvals only: deploy log not verified" and humans count their own pushes in the Netlify dashboard (D3 rule 4).
3. `deploy-succeeded` writes a row only when `context = production` and the payload `site_id` matches the function's `SITE_ID`. A forged call can only add rows, which makes Approve stop **earlier**, never later (fail safe). The deploy ID primary key stops double counting.

## D25 — Bars near me (2026-12-13)
Project lead decision. Replaces D18's "no geolocation": fans may sort bars by distance, the city filter stays.

1. **Tap only.** The browser asks for permission only after the fan taps "Near me" (never on load). Granted: bars sort by distance and show miles. Denied, unavailable, timeout or error: a short friendly message and the city filter keeps working.
2. **Distance is computed in the browser** (haversine). The fan's location is **never sent, stored or logged**: not to Supabase, a function, analytics, the URL or localStorage. It lives in component state only.
3. **Ordering.** With a location: by distance; venues without coordinates last, then by name; Featured keeps its badge but not its top position. Without a location: unchanged (Featured first, then by name). `venues_for_match` keeps that no-location order; the browser re-sorts.
4. **Schema.** `venues.latitude` and `venues.longitude` are nullable `double precision` with range checks (-90..90, -180..180) and a check that both are set or both null. No PostGIS. `venues_for_match` returns them as its last two columns. Owners set them on their own venue through the existing RLS; `protect_venue_admin_columns` is unchanged (status, featured, featured_until, owner_id stay admin-only). Migration `20261213000002_venue_coordinates.sql`.
5. **Owner geocoding.** Once, when the owner saves a venue whose address or city changed or has no coordinates: a Netlify Function calls Nominatim (OpenStreetMap) with at most 1 request per second, a generic `User-Agent` and no personal data, and shows "© OpenStreetMap contributors" (ODbL). If it fails, the owner types latitude and longitude by hand. Nominatim is called only server-side, so the CSP does not change.
6. **Headers.** `Permissions-Policy` becomes `geolocation=(self), camera=(), microphone=()` (was `geolocation=()`), because `geolocation=()` blocks the API entirely. This is not a CSP change.

---

## Future improvements
- MFA (TOTP) for admins, requiring `aal2` for chat, jobs and Approve (D5).
- Branch + pull request + Deploy Preview flow instead of direct commits to `main` (D2).
- Netlify plan upgrade if the deploy budget (D3) becomes the bottleneck.
- Payments for Featured (Stripe), replacing the manual admin toggle.
- GitHub Actions CI running pgTAP, Playwright and Lighthouse on every pull request (D17). It needs a decision on the GitHub token, which has no Workflows permission (D4).
- "Bars near me" with PostGIS (radius queries, indexes) if the venue count outgrows sorting in the browser (D25).
- Before public launch: turn Confirm email on, add CAPTCHA to sign-up, sign-in and reset, and tighten the sign-up rate limits. Turn on leaked-password protection if Supabase moves to Pro (D22). Custom SMTP so forgot-password reaches real users (D23).

## Production costs
| Item | When | Notes |
|---|---|---|
| TheSportsDB paid key | before public launch | Free key `123` is for development (D7) |
| Anthropic API usage | when the key is added (D20) | Capped by the Console spend limit (D6). v1 runs without it. |
| Netlify paid plan | if 300 credits/month is not enough | Pausing the site is the failure mode on Free (D3) |
| Custom SMTP provider | before public launch | Not in v1 (D23): Supabase's built-in email only reaches team members, so forgot-password doesn't work for real users |
| Supabase staging project | only if Deploy Previews are turned on | v1 has one project and no previews (D23) |
| Supabase paid plan | when the free tier's limits or project pausing become a problem | Check Supabase's current Free-plan limits |
