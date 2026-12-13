---
name: watchparty-project-context
description: WatchParty project context for every agent. The docs map, binding decisions (D1–D25), conventions, task and hand-off protocol through the orchestrator, git and review rules, and architecture decision records. Use at the start of any WatchParty task.
---

# WatchParty project context

WatchParty is a mobile-first PWA for soccer fans in South Florida. A fan picks an upcoming match (EPL, UCL, La Liga, MLS, Liga 1 Peru, national teams) and sees the bars in their city showing it, with sound on or off, specials and directions. Bar owners list the matches they show. Bars pay for **Featured**, which the super admin switches on by hand in v1. There are no payments.

## Binding decisions (full text: `docs/decisions.md`)
- **D1** Static front end + Netlify Functions (TheSportsDB, Claude, GitHub) + Supabase (Auth + Postgres). **No other servers.**
- **D2** Agent Console Approve commits straight to `main`, which triggers a production deploy.
- **D3** Netlify **Free** plan: 300 credits/month, hard limit, so the site is *paused* if exceeded. 15 credits per production deploy, so the budget is **max 10 deploys/month**. Docs-only commits skip the build (the `ignore` rule sits in `[build]`).
- **D4** One fine-grained GitHub token (this repo, Contents read/write), used **only** by `agent-approve`.
- **D5** No MFA in v1 (future improvement).
- **D6** Keep the path allow-list and the spend limits.
- **D7** TheSportsDB free key `123`. A paid key is a production cost.
- **D8** The admin can add a match by hand.
- **D9** Demo venues have made-up names labeled "(Demo)" with `is_demo = true`.
- **D10** An agent's display name and personality live in the body of its agent file.
- **D11** 12 shared skills. **D12** The orchestrator runs the team, and experts hand off through it.
- **D13** Public data is read straight from Supabase or from CDN-cached responses, never through a function per request.
- **D14** Agent models: opus for hard reasoning, sonnet for everyday work, haiku for small jobs.
- **D15** Fans read venues with `supabase.rpc('venues_for_match')` directly. There is no `venues-for-match` function (ADR 0001).
- **D16** Every production deploy is counted (`deploy-succeeded` → `deploy_log`), human pushes too. Approve stops at 8 deploys (80%) or when the month's credits pass 80%.
- **D17** No GitHub Actions CI in v1. Vitest and the secret scan run inside `npm run build`. pgTAP, Playwright + axe and Lighthouse run in the development session before pushing app changes.
- **D18** (superseded by D25) Venues are filtered by city, Featured first, then by name.
- **D25** Bars near me: a "Near me" tap asks for location, distance is computed in the browser and the location never leaves the device. `venues.latitude`/`longitude` (no PostGIS). With location: sort by distance (no coordinates last), Featured keeps its badge. `Permissions-Policy: geolocation=(self)`.

## Docs map (read the relevant one before acting)
| Area | Doc |
|---|---|
| Use case, roles, scope | `docs/01-use-case.md` |
| Match data (verified free-key results) | `docs/02-thesportsdb.md` |
| Schema, roles, RLS (verified SQL) | `docs/03-data-model-and-rls.md` |
| PWA installability | `docs/04-pwa-installability.md` |
| Architecture, env vars, headers | `docs/05-architecture.md` |
| Agent Console | `docs/06-agent-console.md` |
| Testing and accessibility | `docs/07-testing-and-accessibility.md` |
| Team and skills | `docs/expert-roster.md` |
| Architecture decision records | `docs/adr/` |

Facts marked **(verified)** in the docs were tested live. Facts marked **(to verify)** must be checked before you rely on them.

## How work flows
1. Only the **orchestrator** assigns work. Each task comes with a goal, inputs, acceptance criteria and the files you may touch.
2. Stay in your lane. If a task needs another expert, **do not do their part**. Say so in your hand-off.
3. You cannot start other agents. End every task with a **hand-off note** for the orchestrator:

```
## Hand-off
Status: done | blocked | needs-review
Changed: <files>
Decisions made: <short list, or "none">
Needs from others: <agent-id: what>   (or "none")
Risks / open questions: <list>
Verify by: <command or steps>
```

## Conventions
- Never put a secret in client code or in a public env var (`VITE_*`, `PUBLIC_*`).
- Times are stored in UTC and shown in `America/New_York`.
- Keep changes small and focused, with a clear commit message (`area: what and why`). Keep `main` deployable, because every app-changing commit to `main` costs a deploy (D3).
- If you find a doc that is wrong, fix the doc in the same change. A decision that changes the architecture gets a short ADR in `docs/adr/NNNN-title.md` (Context, Decision, Consequences) and an entry in `docs/decisions.md` **only when the project lead approves it**.
- Security (`security-engineer`) and QA (`qa-engineer`) can block a change. The architect can block a change that breaks D1.
