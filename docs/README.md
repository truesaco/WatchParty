# WatchParty research docs

WatchParty is a mobile-first Progressive Web App (PWA) for soccer fans in South Florida. A fan picks an upcoming match (Premier League, Champions League, La Liga, MLS, Liga 1 Peru or a national-team game) and sees which bars and restaurants in their city are showing it: sound on or off, specials, and a directions link. Bar owners create an account and list the matches they will show. Bars pay for a **Featured** spot. In v1 a super admin turns Featured on by hand, and no payments are built.

These documents are the shared context for the team of expert agents that will build the app. Read them in order the first time. After that, each file stands on its own.

| # | File | What it answers |
|---|------|-----------------|
| 1 | [01-use-case.md](01-use-case.md) | Who uses the app, what they do, what v1 includes and leaves out |
| 2 | [02-thesportsdb.md](02-thesportsdb.md) | **Live-tested** free-key results, the endpoints to use, Eastern-time display, caching under 30 req/min |
| 3 | [03-data-model-and-rls.md](03-data-model-and-rls.md) | Supabase tables, the three roles (fan, owner, admin), row level security SQL |
| 4 | [04-pwa-installability.md](04-pwa-installability.md) | What makes it installable on iPhone and Android, service worker plan, when you would need Capacitor |
| 5 | [05-architecture.md](05-architecture.md) | Static Netlify site + Netlify Functions + Supabase: layout, data flow, env vars |
| 6 | [06-agent-console.md](06-agent-console.md) | The in-app Agent Console: listing agents, chatting through the Claude API, the approve-to-commit flow, security, long jobs |
| 7 | [07-testing-and-accessibility.md](07-testing-and-accessibility.md) | Test strategy (unit, RLS, end-to-end, PWA) and accessibility (WCAG 2.2 AA) |
| 8 | [08-auth-flows.md](08-auth-flows.md) | Sign up, log in, forgot and reset password, Continue with Google, the Account tab, errors, accessibility, English and es-US copy |
| 9 | [09-screens-v1.md](09-screens-v1.md) | Every v1 screen: routes, layout, states, guards and the copy keys the front end uses |
| — | [decisions.md](decisions.md) | **Decision log (D1–D25): overrides older text in every other doc.** Netlify Free credit budget, one GitHub token, no MFA in v1, demo venues, deploy counting, no CI, no PostGIS, "Bars near me" (D25) |
| — | [adr/](adr/) | Architecture decision records with the full reasoning behind a decision ([0001](adr/0001-venues-read-direct-rpc.md): venues read with a direct database call; [0002](adr/0002-all-headers-in-generated-headers-file.md): all headers in one generated `_headers`; [0003](adr/0003-no-netlify-blobs-in-v1.md): no Netlify Blobs in v1, proposed) |
| — | [plans/](plans/) | Build plans; the current one is [2026-12-13-v1-build.md](plans/2026-12-13-v1-build.md) (stack, file ownership, shared contracts, waves) |
| — | [expert-roster.md](expert-roster.md) | The 14 expert agents that design, build, test, deploy and run the app, and the skills they share |
| — | [agent-brains.md](agent-brains.md) | Each agent's model, first name, personality and knowledge folder (D14) |

Team files (built from [expert-roster.md](expert-roster.md)): 14 subagents in `.claude/agents/`, 12 shared skills in `.claude/skills/`, and the team guide in [`CLAUDE.md`](../CLAUDE.md). Start a team session with `claude --agent orchestrator`.

Supporting files:

- [scripts/check-thesportsdb.sh](scripts/check-thesportsdb.sh) re-runs the free-tier checks from doc 02 at a polite pace, so the findings can be re-verified at any time.
- [scripts/supabase-auth-stub.sql](scripts/supabase-auth-stub.sql) + [scripts/rls-smoke.sql](scripts/rls-smoke.sql) test the doc 03 and doc 06 §7 SQL on plain Postgres 16.

## Key decisions at a glance

The binding list is [decisions.md](decisions.md). In short: Approve commits straight to `main`; Netlify **Free** plan with a 10-deploys-per-month budget; one fine-grained GitHub token used only on Approve; no MFA in v1; TheSportsDB free key (a paid key is a production cost); manual add-a-match for the admin; demo venues labeled Demo; public data read straight from Supabase or cached responses, not a function per request (D13); agent models by job (D14); venues read with a direct database call (D15); every production deploy counted, with Approve stopping at 80% of the budget (D16); no GitHub Actions CI in v1, tests run in the build and the development session (D17); venues filtered by city, with "Near me" distance sorting on the device and no PostGIS (D25); agents can't edit the decision log or `docs/scripts/` (D19); v1 runs with no Claude key and no GitHub token, so the Agent Console's chat and Approve are built but off (D20); security quick fixes: keys in Production only, `http(s)` venue links, `/api/matches` ignores unknown parameters, admins made only in SQL (D21); sign-in with email + password or Google, open sign-up, email confirmation off in v1, every function checks the token and role (D22); admin pages need a Google sign-in, one Supabase project and no Deploy Previews, `supabase/` skips the build, the GitHub token needs the test-file gap closed first, no password-reset email for real users in v1 (D23); the deploy count is the larger of the deploy log and committed approvals, so Approve stays safe if the deploy event never fires (D24).


1. **The match feed is built server-side, on a schedule.** The free TheSportsDB key returns only **1** event from "next events by league" and only **3** from "events by day". It returns the **whole round** from `eventsround.php`. A scheduled function finds each league's current round, then fetches that round and the next one into Supabase. The browser never calls TheSportsDB directly.
2. **All times are stored in UTC and shown in `America/New_York`.** TheSportsDB's `strTimestamp` is UTC with no `Z` suffix. Do not use `strTimeLocal`, which is the stadium's local time.
3. **Supabase does auth, Postgres and RLS.** A bar owner can edit only rows whose `owner_id = auth.uid()`. A trigger blocks owners from changing `is_featured`, `status` or `owner_id`. Only an admin can change those columns.
4. **Plain PWA first, no native wrapper.** Wrap the app with Capacitor (or a Trusted Web Activity on Android) only if store listing or native features become a requirement (see doc 04).
5. **The Agent Console is admin-only.** The Claude key and the GitHub token live only in Netlify Function environment variables. Agents can *propose* changes. A commit happens only after a human clicks **Approve**, and only to allow-listed paths. Long agent jobs run in a background function (up to 15 minutes) and the browser polls for status. In v1 the keys are not set, so chat, jobs and Approve are off (D20).

## Platform limits used throughout (checked December 2026)

| Limit | Value | Source |
|---|---|---|
| TheSportsDB free key | `123`, about 30 requests/minute, capped result counts (see doc 02) | thesportsdb.com/documentation, plus live tests |
| Netlify synchronous function | 60 s, not configurable | docs.netlify.com/build/functions/configuration |
| Netlify streaming function | 60 s, 20 MB response | docs.netlify.com/build/functions/api |
| Netlify background function | 15 min, client gets `202` immediately | docs.netlify.com/build/functions/background-functions |
| Netlify scheduled function | 30 s | docs.netlify.com/build/functions/scheduled-functions |
| Claude default model | `claude-opus-5-5` (Sonnet: `claude-sonnet-5-5`, Haiku: `claude-haiku-5-5`) | Claude API docs |

## Conventions for agents

- Read the relevant doc before you change an area. If you find a doc is wrong, fix the doc in the same change.
- Never put a secret in client code or in a variable your bundler exposes to the browser (for example `VITE_*`). See doc 05.
- Facts marked **(verified)** were tested live on 2026-12-12. Facts marked **(to verify)** are reasoned but untested.
