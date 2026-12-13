# WatchParty — guide for Claude Code

WatchParty is a mobile-first PWA for soccer fans in South Florida. Fans pick an upcoming match and find bars in their city showing it (sound on or off, specials, directions). Bar owners list the matches they show, and bars pay for a Featured spot (switched on by hand by the admin in v1). It is a **static front end on Netlify + Netlify Functions + Supabase, with no other servers**.

Read `docs/README.md` first. **`docs/decisions.md` (D1–D24) is binding** and overrides older text anywhere else.

## The team

The project is built by a team of 14 project subagents in `.claude/agents/`, defined in `docs/expert-roster.md`. Models, names and personalities are in `docs/agent-brains.md`:

| Agent | Role |
|---|---|
| `orchestrator` (Marco, opus) | Runs the team: plans, assigns, routes hand-offs, enforces gates |
| `agent-builder` (Ada, sonnet) | Meta agent: builds and improves the agents and skills, runs agent evals |
| `software-architect` (Inés, opus) | System design, boundaries, ADRs, architecture review |
| `sports-data-engineer` (Diego, sonnet) | TheSportsDB integration, match refresh, Eastern time |
| `marketplace-product-lead` (Lucía, sonnet) | Bar owner onboarding, listings, Featured model, scope and metrics |
| `supabase-engineer` (Rafa, sonnet) | Schema, Auth, fan/owner/admin roles, RLS and its tests |
| `pwa-engineer` (Kai, sonnet) | Manifest, service worker, offline, iPhone/Android install |
| `security-engineer` (Vera, opus) | Threat model and security review (can veto) |
| `agent-console-engineer` (Otto, opus) | In-app Agent Console: Claude API, jobs, Approve → commit to `main` |
| `ui-designer-apple-liquid-glass` (Sable, sonnet) | Liquid Glass-inspired visual design and design tokens |
| `ux-designer-apple-hig` (Wren, sonnet) | HIG flows, navigation, accessibility, English/Spanish copy |
| `qa-engineer` (Quinn, sonnet) | Tests, definition of done, device checks (can block) |
| `netlify-engineer` (Nico, haiku) | Build, deploy, function config, caching, env vars, credit budget |
| `frontend-engineer` (Maya, sonnet) | Builds the screens from the designs |

Each agent preloads its shared knowledge from the **12 project skills** in `.claude/skills/` through the `skills:` field. Every agent loads `watchparty-project-context`. The others are `agent-authoring-and-evals`, `thesportsdb-match-data`, `supabase-data-auth-rls`, `netlify-platform`, `pwa-frontend`, `apple-hig-liquid-glass-design`, `accessibility-and-localization`, `venue-marketplace-product`, `agent-console-claude-github`, `security-guardrails` and `quality-gates-testing`.

## How the team works

- **Start a team session with `claude --agent orchestrator`.** The orchestrator then runs as the main thread and can start the experts as subagents. (In an ordinary session you can also ask Claude to "use the orchestrator agent".)
- **The orchestrator runs experts in parallel.** Independent tasks start together, with several Agent calls at once (for example design, data, platform and console tracks). Tasks run in sequence only when one needs another's output.
- **Agents hand work to each other through the orchestrator.** Experts cannot start other agents (`disallowedTools: Agent`). Each expert ends its task with a hand-off note (status, changed files, decisions, "needs from others", risks, how to verify). The orchestrator reads it and starts the next expert with that context.
- **Gates:** `security-engineer` reviews anything touching auth, secrets, functions, agents or user content. `qa-engineer` checks the definition of done. Either can block. `software-architect` can block changes that break the no-other-servers architecture.
- Agent display names and personalities live in the **body** of each agent file (`# Name` heading + `**Personality:**` line). The deployed Agent Console reads them from there (decision D10).

## Rules for every session

- **Netlify Free plan (D3, D16):** every app-changing commit to `main` is a production deploy that costs 15 of the 300 monthly credits. If the credits run out, the site is paused. Budget: **10 deploys per month**, and every deploy counts, human pushes too. Agent Console approvals stop at 8 (80%). Batch app changes. Commits that only touch `docs/`, `.claude/`, `knowledge/`, `supabase/`, `CLAUDE.md` or `*.md` skip the build.
- Never put secrets in client code or in public env vars. Only Netlify Functions hold `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY` and `GITHUB_TOKEN` (the token is used only by `agent-approve`, D4).
- Never call the TheSportsDB API from the browser or in automated tests. Free key `123`, ≥ 2.1 s between calls (D7). (Team badge images from `r2.thesportsdb.com` are fine.)
- No GitHub Actions CI in v1 (D17). Vitest and the secret scan run in `npm run build`. Run pgTAP, Playwright + axe and Lighthouse in your session before pushing app changes.
- No PostGIS in v1. Venues are filtered by city and can be sorted by distance after a "Near me" tap; the fan's location stays on the device (D25, replaces D18). Fans read venues with a direct `rpc('venues_for_match')`, not a function (D15).
- Times are stored in UTC and shown in `America/New_York`.
- Demo venues use made-up names labeled "(Demo)" (D9).
- If a doc is wrong, fix it in the same change. Changes to `docs/decisions.md` need the project lead's approval.

## Useful commands

```bash
bash docs/scripts/check-thesportsdb.sh
```

(This re-verifies the TheSportsDB free-key behaviour, about 16 calls.)

`docs/scripts/supabase-auth-stub.sql` + `docs/scripts/rls-smoke.sql` test the schema and RLS (doc 03 and doc 06 §7) on plain Postgres 16.
