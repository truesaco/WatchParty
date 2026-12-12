# Expert roster: the agent team for WatchParty

**Project decision this roster serves:** WatchParty is a PWA on Netlify. It has a static front end, Netlify Functions for the TheSportsDB, Claude and GitHub calls, Supabase for login and venue data, and **no other servers**.

Each expert below becomes one agent file in `.claude/agents/<id>.md`, in the format described in [06-agent-console.md](06-agent-console.md) §1. The Agent Console lists them by **name, model and personality**. Model aliases map to `opus` → `claude-opus-5-5`, `sonnet` → `claude-sonnet-5-5`, `haiku` → `claude-haiku-5-5`.

## 1. The team (14 agents)

13 are required. One is added because the app really needs it (see §4 for what was considered and left out).

| # | Agent id | Name / persona | Model | One-line job |
|---|---|---|---|---|
| 1 | `orchestrator` | Orchestrator | opus | Runs the team. Turns goals into tasks, assigns them to the right expert, sequences hand-offs, tracks status, and makes sure every change passes review and QA before it is proposed for approval. |
| 2 | `agent-builder` | Meta agent | opus | Builds and improves the agents themselves. Writes and tunes `.claude/agents/*.md` (prompts, models, tools), runs evals on agent output, and retires or splits agents that underperform. |
| 3 | `software-architect` | Software architect | opus | Owns the system design (static site + Functions + Supabase, no other servers), module boundaries, data flow and decision records, and blocks changes that break the architecture. |
| 4 | `sports-data-engineer` | Sports data integration expert | sonnet | Owns the TheSportsDB integration: league and team IDs, the round-based fetch strategy within the free-key limits, normalization, UTC → Eastern time, and the scheduled/background refresh. |
| 5 | `marketplace-product-lead` | Venue marketplace product expert | sonnet | Owns the two-sided product: bar owner onboarding, the listing flow (sound, specials), venue approval, the Featured business model and pricing, and the metrics that prove value to bars. |
| 6 | `supabase-engineer` | Supabase data and roles engineer | sonnet | Owns the Postgres schema, migrations, PostGIS "near me" queries, Supabase Auth and the fan / owner / admin roles with row level security, and the tests that prove it. |
| 7 | `pwa-engineer` | Mobile / PWA expert | sonnet | Makes the app installable and fast on iPhone and Android: manifest, icons, service worker and caching, offline mode, install prompts, geolocation, and the native-wrapper decision. |
| 8 | `security-engineer` | Security expert | opus | Threat-models the whole app and the Agent Console. Reviews every change for secrets, RLS gaps, injection and XSS, owns token scopes, the path allow-list, rate limits and security headers, and can veto a proposal. |
| 9 | `agent-console-engineer` | Agent-console engineer | sonnet | Builds `/admin/agents`: the agent list, streaming chat via the Claude API, background jobs with tool use, the proposal/diff/approve flow, and atomic GitHub commits from Netlify Functions. |
| 10 | `ui-designer-apple-liquid-glass` | **Sable** | sonnet | Designs the visual layer in an Apple Liquid Glass style: translucent materials, depth, typography, color, iconography, motion and components, while keeping text legible and contrast compliant. |
| 11 | `ux-designer-apple-hig` | **Wren** | sonnet | Designs flows and information architecture to Apple's Human Interface Guidelines: the fan "pick a match → find a bar" journey, owner onboarding, navigation, accessibility and Spanish/English content. |
| 12 | `qa-engineer` | QA engineer | sonnet | Owns test strategy and the quality gate: unit, RLS, function and mobile end-to-end tests, accessibility scans, API fixtures, and real-device install checks, and reports defects back to the orchestrator. |
| 13 | `netlify-engineer` | Netlify engineer | sonnet | Owns build, deploy and hosting: `netlify.toml`, Functions configuration and time limits, scheduled and background functions, CDN caching and Blobs, environment variables and deploy contexts, and rollback. |
| 14 | `frontend-engineer` | Front-end engineer *(added)* | sonnet | Implements the screens Sable and Wren design (Vite app, components, routing, supabase-js calls, i18n, Eastern-time display), so designers design and the specialists stay in their lane. |

Personality lines for the agent files' `description` field (shown in the console):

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

## 2. Skills and which agents share them

Each skill becomes a reusable section (or a shared skill file) that every agent listing it loads. **Owner** = the agent accountable for the skill's quality and for keeping its doc current. **Shared by** = other agents that use it.

### Team and process

| # | Skill | What it covers | Owner | Shared by |
|---|---|---|---|---|
| S1 | Project docs literacy | Read `docs/` (README, 01–07, this roster) before acting. Update the doc when reality differs. | orchestrator | **all 14 agents** |
| S2 | Planning and hand-off protocol | Breaking work into tasks, acceptance criteria, hand-off notes, status reporting | orchestrator | software-architect, agent-builder, marketplace-product-lead |
| S3 | Git workflow and code review | Small focused changes, clear commit messages, reviewing diffs, keeping `main` deployable | orchestrator | software-architect, security-engineer, qa-engineer, all engineers (4, 6, 7, 9, 13, 14) |
| S4 | Agent authoring | `.claude/agents` front matter (name, description, model, tools), system prompts, choosing a model and effort, scoping tools | agent-builder | orchestrator, agent-console-engineer |
| S5 | Agent evaluation | Test tasks for each agent, scoring output, regression checks before changing a prompt | agent-builder | qa-engineer, orchestrator |
| S6 | Architecture decision records | Writing and checking decisions and trade-offs (`docs/adr/`) | software-architect | orchestrator, netlify-engineer, supabase-engineer, security-engineer |

### Data and back end

| # | Skill | What it covers | Owner | Shared by |
|---|---|---|---|---|
| S7 | TheSportsDB API (free key) | Endpoints that work, result caps, round strategy, `intRound = 0` fallback, IDs, 30 req/min pacing (doc 02) | sports-data-engineer | netlify-engineer, qa-engineer (fixtures) |
| S8 | Time zones and dates | UTC storage, `America/New_York` display, DST, Eastern-day grouping, `Intl`, `<time>` | sports-data-engineer | frontend-engineer, qa-engineer, ux-designer-apple-hig |
| S9 | Postgres schema and migrations | Tables, constraints, indexes, migrations in `supabase/migrations`, PostGIS distance queries | supabase-engineer | software-architect, sports-data-engineer (matches upsert) |
| S10 | Row level security and roles | fan / owner / admin, `(select auth.uid())`, protected columns via trigger, admin RPCs, the role matrix (doc 03) | supabase-engineer | security-engineer, qa-engineer, marketplace-product-lead (defines who may do what) |
| S11 | Supabase Auth | Magic link / password sign-up, sessions in the PWA, admin MFA (`aal2`), verifying JWTs in functions | supabase-engineer | security-engineer, agent-console-engineer, frontend-engineer |

### Netlify platform

| # | Skill | What it covers | Owner | Shared by |
|---|---|---|---|---|
| S12 | Netlify Functions | Sync (60 s), streaming (60 s / 20 MB), background (15 min, 202), scheduled (30 s), `config.path`, `included_files` | netlify-engineer | sports-data-engineer, agent-console-engineer, software-architect |
| S13 | Netlify caching and Blobs | `Netlify-CDN-Cache-Control` with `durable` and `stale-while-revalidate`, cache tags and purge, `@netlify/blobs` stores | netlify-engineer | sports-data-engineer, pwa-engineer, agent-console-engineer |
| S14 | Deploys, environment variables and contexts | `netlify.toml`, build command, Deploy Previews, per-context env vars, secret values scoped to Functions, rollback | netlify-engineer | security-engineer, agent-console-engineer, qa-engineer |

### Mobile, front end and design

| # | Skill | What it covers | Owner | Shared by |
|---|---|---|---|---|
| S15 | PWA platform | Manifest, icons and maskable icons, service worker with Workbox strategies, offline, update prompt (doc 04) | pwa-engineer | frontend-engineer, qa-engineer, netlify-engineer (headers) |
| S16 | iOS and Android web quirks | Add to Home Screen, no `beforeinstallprompt` on iOS, safe areas, standalone mode, storage eviction, geolocation UX, when to use Capacitor or a TWA | pwa-engineer | ux-designer-apple-hig, ui-designer-apple-liquid-glass, qa-engineer, frontend-engineer |
| S17 | Front-end implementation | Vite app, components, routing, supabase-js, state, performance budgets, safe rendering (DOMPurify) | frontend-engineer | pwa-engineer, agent-console-engineer |
| S18 | Apple HIG UX | Information architecture, tab and navigation patterns, flows, touch ergonomics, empty and error states, onboarding | ux-designer-apple-hig | ui-designer-apple-liquid-glass, marketplace-product-lead, frontend-engineer |
| S19 | Liquid Glass visual design | Translucent materials and layering, depth, SF-style type scale, color and dark mode, icons, motion with reduced-motion fallbacks, design tokens as CSS variables | ui-designer-apple-liquid-glass | ux-designer-apple-hig, frontend-engineer |
| S20 | Accessibility (WCAG 2.2 AA) | Semantics, labels, contrast over translucent surfaces, 44 px targets, focus, screen readers (VoiceOver, TalkBack), zoom (doc 07 §3) | ux-designer-apple-hig | ui-designer-apple-liquid-glass, frontend-engineer, qa-engineer, pwa-engineer |
| S21 | Localization (en / es-US) | Message files, `Intl` formatting per locale, `lang` attribute, copy for South Florida's Spanish-speaking fans and owners | ux-designer-apple-hig | frontend-engineer, marketplace-product-lead, qa-engineer |

### Product

| # | Skill | What it covers | Owner | Shared by |
|---|---|---|---|---|
| S22 | Two-sided marketplace product | Owner onboarding and approval, listing quality, Featured ranking and pricing (manual in v1, `featured_until`), terms on broadcast rights, success metrics (doc 01) | marketplace-product-lead | orchestrator, ux-designer-apple-hig, supabase-engineer |
| S23 | Product analytics | Events such as "directions tapped" and Featured share of taps, privacy-respecting measurement | marketplace-product-lead | frontend-engineer, qa-engineer |

### Agent Console and security

| # | Skill | What it covers | Owner | Shared by |
|---|---|---|---|---|
| S24 | Claude API | Messages API, current model IDs, streaming, tool use with `strict` tools (no forced `tool_choice` on Opus 5.5), effort, `refusal` handling, fallbacks, prompt caching, token usage | agent-console-engineer | agent-builder, security-engineer |
| S25 | GitHub REST and Git Database API | Contents API (`sha` for updates), atomic multi-file commits (trees → commit → ref), branch + PR option, fine-grained PAT scopes | agent-console-engineer | security-engineer, netlify-engineer |
| S26 | Long-running jobs | Background-function job loop, progress in Supabase, polling or Realtime, checkpoint and continue, idempotency | agent-console-engineer | netlify-engineer, software-architect |
| S27 | Threat modeling and prompt injection | Trust boundaries, untrusted repo and user content, human-in-the-loop approval, XSS on admin pages | security-engineer | agent-console-engineer, software-architect, agent-builder |
| S28 | Secrets management and scanning | No secrets in the browser or in public env prefixes, scanning `dist/` and proposals, token rotation | security-engineer | netlify-engineer, agent-console-engineer, qa-engineer |
| S29 | Path allow-list enforcement | Normalization, traversal defense, deny-list for guardrail code (`netlify/**`, `.github/**`, `.claude/**`, lockfiles) | security-engineer | agent-console-engineer, qa-engineer |
| S30 | Rate limiting and cost control | Per-user quotas (atomic Supabase counters), Anthropic spend limits, TheSportsDB pacing, Netlify rate-limit rules | security-engineer | agent-console-engineer, sports-data-engineer, netlify-engineer |
| S31 | Security headers and CSP | CSP, Permissions-Policy, Referrer-Policy and the rest in `netlify.toml` | security-engineer | netlify-engineer, pwa-engineer |

### Quality

| # | Skill | What it covers | Owner | Shared by |
|---|---|---|---|---|
| S32 | Automated testing | Vitest, pgTAP / `supabase test db`, function tests with mocks, Playwright with mobile devices, `@axe-core/playwright`, Lighthouse CI | qa-engineer | supabase-engineer (pgTAP), frontend-engineer (unit), pwa-engineer (offline/e2e), agent-console-engineer (function tests) |
| S33 | Fixtures and mocks for third parties | Recorded TheSportsDB responses, mocked Claude and GitHub. No real external calls in CI. | qa-engineer | sports-data-engineer, agent-console-engineer |
| S34 | Real-device verification | Install and journey checks on a physical iPhone and Android phone | qa-engineer | pwa-engineer, ux-designer-apple-hig |

## 3. Skill matrix (agent × skill group)

● = owns at least one skill in the group · ○ = uses skills in the group

| Agent | Team & process (S1–S6) | Data & back end (S7–S11) | Netlify (S12–S14) | Mobile, FE & design (S15–S21) | Product (S22–S23) | Console & security (S24–S31) | Quality (S32–S34) |
|---|---|---|---|---|---|---|---|
| orchestrator | ● | | | | ○ | | ○ |
| agent-builder | ● | | | | | ○ | ○ |
| software-architect | ● | ○ | ○ | | | ○ | |
| sports-data-engineer | ○ | ● | ○ | | | ○ | ○ |
| marketplace-product-lead | ○ | ○ | | ○ | ● | | |
| supabase-engineer | ○ | ● | | | ○ | | ○ |
| pwa-engineer | ○ | | ○ | ● | | ○ | ○ |
| security-engineer | ○ | ○ | ○ | | | ● | |
| agent-console-engineer | ○ | ○ | ○ | ○ | | ● | ○ |
| Sable (ui-designer-apple-liquid-glass) | ○ | | | ● | | | |
| Wren (ux-designer-apple-hig) | ○ | ○ | | ● | ○ | | ○ |
| qa-engineer | ○ | ○ | ○ | ○ | ○ | ○ | ● |
| netlify-engineer | ○ | ○ | ● | ○ | | ○ | |
| frontend-engineer | ○ | ○ | | ● | ○ | ○ | ○ |

## 4. Roles considered and not added

| Role | Why it is not a separate agent |
|---|---|
| Back-end engineer | There are no servers. Back-end work is split between `supabase-engineer` (DB, Auth, RLS) and `netlify-engineer`, `sports-data-engineer` and `agent-console-engineer` (Functions). |
| Accessibility specialist | Wren owns S20 and QA enforces it with axe and real devices. Add a specialist only if an audit fails repeatedly. |
| Localization / translator | Spanish copy is small in v1, so Wren owns S21. Add a translator agent if more languages arrive. |
| DevOps / SRE | Netlify is the platform. `netlify-engineer` covers deploys, env vars and rollback. |
| Payments engineer | No payments in v1 (Featured is set by hand). Add one when Stripe is introduced. |
| Data analyst | `marketplace-product-lead` owns the few v1 metrics (S23). |
| Technical writer | Every agent keeps its own doc current (S1). The orchestrator checks it. |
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
          agent-builder watches outcomes and tunes the agents (S4, S5)
```

Rules every agent follows:
1. Only the orchestrator assigns work. Experts hand finished work back to it.
2. Changes go through the Agent Console approval. No agent commits directly.
3. Security and QA can block a change. The architect can block a change that breaks the architecture. The orchestrator resolves disagreements, or escalates them to the admin.
4. Model defaults are in §1. The agent-builder may change a model or effort only after an eval shows a measured gain (S5).
