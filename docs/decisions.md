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
| Match refresh | every 6 h, about 2 min wall time each, 1 GB | about 40 |
| Agent jobs and chat | about 20 jobs × 5 min | about 20 |
| Web requests | about 150,000 | about 30 |
| Bandwidth | about 1 GB (team badges load from TheSportsDB's CDN, not ours) | about 20 |
| **Total** | | **about 260 of 300** |

Rules that follow from it:
1. `agent-approve` refuses to commit when 10 production deploys have already happened this calendar month (counter in Supabase), and the console shows "deploys left this month". Batch several approved proposals into one commit when possible.
2. `netlify.toml` has a build `ignore` command, so commits that only touch `docs/`, `.claude/`, `knowledge/`, `CLAUDE.md` or `*.md` **do not build or deploy**. They cost no deploy credits.
3. Match refresh runs every **6 hours** (not 3), and agent jobs keep the 12-minute cap.
4. Check credit usage in the Netlify dashboard weekly. If usage passes 80%, stop approvals until the next cycle.

## D4 — One GitHub token, used only on Approve (2026-12-12)
A single **fine-grained personal access token**, limited to `truesaco/WatchParty`, with **Contents: Read and write** (Metadata read is automatic) and nothing else (no Workflows permission). It is stored as the `GITHUB_TOKEN` environment variable (secret, Functions scope) and **used only server-side by `agent-approve` when the admin clicks Approve**: to check for conflicts and to commit.

Consequence: agent jobs do **not** call GitHub. To read the code, they use a snapshot of the allow-listed source files bundled into the functions at build time (`[functions] included_files`). That snapshot is the code of the current production deploy. At Approve time, `agent-approve` uses the token to check that the files have not changed on `main` since then (stale check).

## D5 — No two-factor sign-in in v1 (2026-12-12)
The Agent Console requires a signed-in Supabase user with `role = 'admin'`. **MFA (TOTP, `aal2`) is a future improvement**, tracked in [Future improvements](#future-improvements).

## D6 — Keep the path allow-list and spend limits (2026-12-12)
The allow-list and deny-list in doc 06 §6 stay as written. So do the per-admin quotas, the Anthropic Console monthly spend limit, the `max_tokens` and tool-call caps, and the Netlify deploy budget (D3).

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

---

## Future improvements
- MFA (TOTP) for admins, requiring `aal2` for chat, jobs and Approve (D5).
- Branch + pull request + Deploy Preview flow instead of direct commits to `main` (D2).
- Netlify plan upgrade if the deploy budget (D3) becomes the bottleneck.
- Payments for Featured (Stripe), replacing the manual admin toggle.

## Production costs
| Item | When | Notes |
|---|---|---|
| TheSportsDB paid key | before public launch | Free key `123` is for development (D7) |
| Anthropic API usage | from day one | Capped by the Console spend limit (D6) |
| Netlify paid plan | if 300 credits/month is not enough | Pausing the site is the failure mode on Free (D3) |
| Supabase paid plan | when the free tier's limits or project pausing become a problem | Check Supabase's current Free-plan limits |

## D13 — Public data is read without a function call per request (2026-12-12)
Public data (matches and venues) is read **straight from Supabase** with the publishable key, protected by RLS, or from **CDN-cached responses**. It is **not** read through a Netlify Function on every request. The reason is the Free plan's 300-credit cap (D3). Function compute costs 10 credits per GB-hour. A measured model of v1 traffic (`knowledge/netlify-engineer/examples/03-credit-budget.mjs`) puts uncached function reads at about 312 credits a month, which would pause the site. Direct and cached reads come to about 248. Netlify Functions are kept for work that needs a secret or a third party: the TheSportsDB refresh, the Claude API, the GitHub commit on Approve, and admin actions.

## D14 — Agent models and names (2026-12-12)
Each agent's model is set in its `model:` field. The rule:
- `opus` for hard reasoning and costly mistakes: orchestrator, software-architect, security-engineer, agent-console-engineer.
- `sonnet` for strong everyday engineering and design.
- `haiku` for small, well-defined jobs.

Each agent has a first name and a personality in its file body (D10). The full list is in `docs/agent-brains.md`.
