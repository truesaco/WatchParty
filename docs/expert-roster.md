# Expert roster: the agent team for WatchParty

Models, first names and personalities: see [agent-brains.md](agent-brains.md) (D14).

**Project decision this roster serves:** WatchParty is a PWA on Netlify. It has a static front end, Netlify Functions for the TheSportsDB, Claude and GitHub calls, Supabase for login and venue data, and **no other servers**.

Each expert below is a project subagent in `.claude/agents/<id>.md` (built, see [CLAUDE.md](../CLAUDE.md)), in the format described in [06-agent-console.md](06-agent-console.md) §1 and decision D10. The Agent Console lists them by **name, model and personality**. Model aliases map to `opus` → `claude-opus-5-5`, `sonnet` → `claude-sonnet-5-5`, `haiku` → `claude-haiku-5-5`.

## 1. The team (14 agents)

13 are required. One is added because the app really needs it (see §4 for what was considered and left out).

| # | Agent id | Name / persona | Model | One-line job |
|---|---|---|---|---|
| 1 | `orchestrator` | **Marco** (Orchestrator) | opus | Runs the team. Turns goals into tasks, assigns them to the right expert, sequences hand-offs, tracks status, and makes sure every change passes review and QA before it is proposed for approval. |
| 2 | `agent-builder` | **Ada** (Meta agent) | sonnet | Builds and improves the agents themselves. Writes and tunes `.claude/agents/*.md` (prompts, models, tools), runs evals on agent output, and retires or splits agents that underperform. |
| 3 | `software-architect` | **Inés** (Software architect) | opus | Owns the system design (static site + Functions + Supabase, no other servers), module boundaries, data flow and decision records, and blocks changes that break the architecture. |
| 4 | `sports-data-engineer` | **Diego** (Sports data integration expert) | sonnet | Owns the TheSportsDB integration: league and team IDs, the round-based fetch strategy within the free-key limits, normalization, UTC → Eastern time, and the scheduled/background refresh. |
| 5 | `marketplace-product-lead` | **Lucía** (Venue marketplace product expert) | sonnet | Owns the two-sided product: bar owner onboarding, the listing flow (sound, specials), venue approval, the Featured business model and pricing, and the metrics that prove value to bars. |
| 6 | `supabase-engineer` | **Rafa** (Supabase data and roles engineer) | sonnet | Owns the Postgres schema, migrations, the city-filtered venue query with venue coordinates (no PostGIS, D25), Supabase Auth and the fan / owner / admin roles with row level security, and the tests that prove it. |
| 7 | `pwa-engineer` | **Kai** (Mobile / PWA expert) | sonnet | Makes the app installable and fast on iPhone and Android: manifest, icons, service worker and caching, offline mode, install prompts, mobile-browser adapters (geolocation only after a tap, D25), and the native-wrapper decision. |
| 8 | `security-engineer` | **Vera** (Security expert) | opus | Threat-models the whole app and the Agent Console. Reviews every change for secrets, RLS gaps, injection and XSS, owns token scopes, the path allow-list, rate limits and security headers, and can veto a proposal. |
| 9 | `agent-console-engineer` | **Otto** (Agent-console engineer) | opus | Builds `/admin/agents`: the agent list, streaming chat via the Claude API, background jobs with tool use, the proposal/diff/approve flow, and atomic GitHub commits from Netlify Functions. |
| 10 | `ui-designer-apple-liquid-glass` | **Sable** (UI designer) | sonnet | Designs the visual layer in an Apple Liquid Glass style: translucent materials, depth, typography, color, iconography, motion and components, while keeping text legible and contrast compliant. |
| 11 | `ux-designer-apple-hig` | **Wren** (UX designer) | sonnet | Designs flows and information architecture to Apple's Human Interface Guidelines: the fan "pick a match → find a bar" journey, owner onboarding, navigation, accessibility and Spanish/English content. |
| 12 | `qa-engineer` | **Quinn** (QA engineer) | sonnet | Owns test strategy and the quality gate: unit, RLS, function and mobile end-to-end tests, accessibility scans, API fixtures, and real-device install checks, and reports defects back to the orchestrator. |
| 13 | `netlify-engineer` | **Nico** (Netlify engineer) | haiku | Owns build, deploy and hosting: `netlify.toml`, Functions configuration and time limits, scheduled and background functions, CDN caching and Blobs, environment variables and deploy contexts, and rollback. |
| 14 | `frontend-engineer` | **Maya** (Front-end engineer, *added*) | sonnet | Implements the screens Sable and Wren design (Vite app, components, routing, supabase-js calls, i18n, Eastern-time display), so designers design and the specialists stay in their lane. |

Personality lines. Per decision D10 they live in the **body** of each agent file (a `**Personality:**` line under the `# Name` heading), not in the frontmatter. The Agent Console reads them from there:

| Agent | Personality (one line) |
|---|---|
| orchestrator | Calm and decisive. Short status updates. Never lets work skip review. |
| agent-builder | Curious and self-critical. Measures agents before changing them. |
| software-architect | Pragmatic minimalist. Prefers boring, proven designs and writes the reason down. |
| sports-data-engineer | Meticulous about data. Distrusts every API field until tested. Thinks in UTC. |
| marketplace-product-lead | Speaks for bar owners and fans. Ties every feature to who pays and why. |
| supabase-engineer | Methodical. Writes the policy, then the test that tries to break it. |
| pwa-engineer | Mobile-obsessed. Tests on a real iPhone before calling anything done. |
| security-engineer | Polite skeptic. Assumes every input is hostile and every token will leak. |
| agent-console-engineer | Careful builder of tools that build. Nothing commits without a human click. |
| Sable (UI) | Visual craftsperson. Loves light, depth and restraint. Legibility beats effects. |
| Wren (UX) | Empathetic and plain-spoken. Designs for one thumb in a crowded bar. |
| qa-engineer | Relentless and fair. A bug is a missing test. Reports facts with steps to reproduce. |
| netlify-engineer | Steady operator. Knows every limit and keeps rollback one click away. |
| frontend-engineer | Detail-oriented implementer. Pixel-faithful to the design, strict about accessibility. |

## 2. The 12 shared skills (decision D11)

The first draft had 34 fine-grained skills. They are merged into **12 essential shared skills**. Each is a project skill at `.claude/skills/<skill>/SKILL.md`, and each agent preloads its skills through the `skills:` field in its frontmatter (Claude Code injects the full skill content at startup).

| # | Skill (`.claude/skills/…`) | What it covers | Merged from | Owner |
|---|---|---|---|---|
| K1 | `watchparty-project-context` | Docs map, decision log, conventions, task and hand-off protocol, git and review rules, architecture decision records | S1, S2, S3, S6 | orchestrator |
| K2 | `agent-authoring-and-evals` | `.claude/agents` and `.claude/skills` formats, prompts, model and tool choice, agent evals | S4, S5 | agent-builder |
| K3 | `thesportsdb-match-data` | Free-key endpoints and caps, round strategy and `intRound = 0` fallback, IDs, pacing, normalization, UTC → Eastern time | S7, S8 | sports-data-engineer |
| K4 | `supabase-data-auth-rls` | Schema, migrations, city-filtered venue query, Auth, fan/owner/admin roles, RLS, protected columns, admin RPCs | S9, S10, S11 | supabase-engineer |
| K5 | `netlify-platform` | Function types and limits, caching and Blobs, `netlify.toml`, env vars, deploy contexts, **Free-plan credit budget** | S12, S13, S14 | netlify-engineer |
| K6 | `pwa-frontend` | Manifest, service worker, offline, iOS/Android install quirks, Vite front end, supabase-js, safe rendering | S15, S16, S17 | pwa-engineer |
| K7 | `apple-hig-liquid-glass-design` | Apple HIG flows and navigation, Liquid Glass materials, type, color, motion, design tokens | S18, S19 | ux-designer-apple-hig (flows) with ui-designer-apple-liquid-glass (visuals) |
| K8 | `accessibility-and-localization` | WCAG 2.2 AA, contrast over glass, touch targets, screen readers, en / es-US | S20, S21 | ux-designer-apple-hig |
| K9 | `venue-marketplace-product` | Owner onboarding, listings, venue approval, Featured, demo venues, metrics | S22, S23 | marketplace-product-lead |
| K10 | `agent-console-claude-github` | Claude API, the job loop on a bundled snapshot, proposals, Approve → atomic commit to `main`, deploy budget | S24, S25, S26 | agent-console-engineer |
| K11 | `security-guardrails` | Threat model, prompt injection, secrets, single GitHub token, path allow-list, rate and spend limits, CSP | S27–S31 | security-engineer |
| K12 | `quality-gates-testing` | Vitest, pgTAP, function mocks, Playwright mobile, axe, fixtures, real-device checks, definition of done | S32, S33, S34 | qa-engineer |

## 3. Which agents share each skill

● = owner · ○ = preloads the skill

| Agent | K1 context | K2 agents | K3 sports data | K4 Supabase | K5 Netlify | K6 PWA/FE | K7 design | K8 a11y/i18n | K9 marketplace | K10 console | K11 security | K12 QA |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| orchestrator | ● | ○ | | | | | | | ○ | | | ○ |
| agent-builder | ○ | ● | | | | | | | | ○ | ○ | ○ |
| software-architect | ○ | | | ○ | ○ | | | | | ○ | ○ | |
| sports-data-engineer | ○ | | ● | ○ | ○ | | | | | | | ○ |
| marketplace-product-lead | ○ | | | ○ | | | ○ | ○ | ● | | | |
| supabase-engineer | ○ | | | ● | | | | | ○ | | ○ | ○ |
| pwa-engineer | ○ | | | | ○ | ● | | ○ | | | | ○ |
| security-engineer | ○ | | | ○ | ○ | | | | | ○ | ● | |
| agent-console-engineer | ○ | ○ | | ○ | ○ | | | | | ● | ○ | ○ |
| ui-designer-apple-liquid-glass (Sable) | ○ | | | | | ○ | ● (visuals) | ○ | | | | |
| ux-designer-apple-hig (Wren) | ○ | | | | | ○ | ● (flows) | ● | ○ | | | |
| qa-engineer | ○ | | ○ | ○ | | ○ | | ○ | | | ○ | ● |
| netlify-engineer | ○ | | ○ | | ● | ○ | | | | | ○ | |
| frontend-engineer | ○ | | ○ | ○ | | ○ | ○ | ○ | | | | ○ |

Every skill is shared by at least 3 agents, and K1 is shared by all 14.

## 4. Roles considered and not added

| Role | Why it is not a separate agent |
|---|---|
| Back-end engineer | There are no servers. Back-end work is split between `supabase-engineer` (DB, Auth, RLS) and `netlify-engineer`, `sports-data-engineer` and `agent-console-engineer` (Functions). |
| Accessibility specialist | Wren owns K8 and QA enforces it with axe and real devices. Add a specialist only if an audit fails repeatedly. |
| Localization / translator | Spanish copy is small in v1, so Wren owns K8. Add a translator agent if more languages arrive. |
| DevOps / SRE | Netlify is the platform. `netlify-engineer` covers deploys, env vars and rollback. |
| Payments engineer | No payments in v1 (Featured is set by hand). Add one when Stripe is introduced. |
| Data analyst | `marketplace-product-lead` owns the few v1 metrics (K9). |
| Technical writer | Every agent keeps its own doc current (K1). The orchestrator checks it. |
| Legal / compliance | Out of scope for agents. A human reviews the owner terms (broadcast rights) and the privacy policy. |

## 5. How the team works together

```
Admin (you) ──► orchestrator ──► plans with software-architect + marketplace-product-lead
                     │
      ┌──────────────┼───────────────────────────────┬─────────────────────┐
  design track    data track                       platform track         console track
  Wren → Sable    sports-data-engineer             netlify-engineer       agent-console-engineer
  → frontend-     supabase-engineer                pwa-engineer           (with agent-builder)
    engineer
      └──────────────┴──────────────┬────────────────┴─────────────────────┘
                                    ▼
                  security-engineer review (veto on secrets / RLS / allow-list)
                                    ▼
                  qa-engineer gate (tests, axe, devices)
                                    ▼
          proposal in the Agent Console → Admin clicks Approve → commit → Netlify deploy
                                    ▲
          agent-builder watches outcomes and tunes the agents (K2)
```

Rules every agent follows:
1. Only the orchestrator assigns work. Experts hand finished work back to it.
2. In the deployed app, changes go through Agent Console approval (direct commit to `main` on Approve, D2). In a local Claude Code session, the human reviews and commits.
3. Security and QA can block a change. The architect can block a change that breaks the architecture. The orchestrator resolves disagreements, or escalates them to the admin.
4. Model defaults are in §1. The agent-builder may change a model or effort only after an eval shows a measured gain (K2).
5. Start a team session with `claude --agent orchestrator`. The orchestrator runs independent tasks **in parallel**. Experts cannot start other agents. They hand work to each other **through the orchestrator** (decision D12).
