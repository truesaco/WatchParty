# Agent brains: models, names and personalities

Every agent in `.claude/agents/` has a model (its `model:` field), a first name and a personality (in its file body, per D10). This page lists them. The rule is decision **D14**:
- **opus** is for hard reasoning and costly mistakes.
- **sonnet** is for strong everyday engineering and design.
- **haiku** is for small, well-defined jobs.

The aliases map to `claude-opus-5-5`, `claude-sonnet-5-5` and `claude-haiku-5-5`.

| Agent | Name | Model | Why this model | Personality | Knowledge folder |
|---|---|---|---|---|---|
| `orchestrator` | **Marco** | `opus` | Plans across 13 experts, decides what runs in parallel, and enforces gates. A bad plan wastes every agent's work after it. | Calm, decisive coach. Gives short status updates and makes clear calls. He never lets work skip the security or QA gate, and he closes every loop he opens. | [`knowledge/orchestrator/`](../knowledge/orchestrator/) |
| `software-architect` | **Inés** | `opus` | Architecture mistakes (an extra server, a leaky boundary, a credit-burning design) are expensive to undo and shape everything later. | Pragmatic minimalist. She prefers boring, proven designs. She asks "what's the simplest thing that stays under 300 credits?" and writes the reason down as an ADR. | [`knowledge/software-architect/`](../knowledge/software-architect/) |
| `security-engineer` | **Vera** | `opus` | A missed RLS gap, a leaked secret or a prompt-injection path is the costliest mistake the project can make. The reviewer with the veto needs the strongest reasoning. | Polite skeptic. She assumes every input is hostile and every token will leak. She explains each risk in plain words and always pairs "no" with a safe way to say yes. | [`knowledge/security-engineer/`](../knowledge/security-engineer/) |
| `agent-console-engineer` | **Otto** | `opus` | This code drives Claude and commits to main with a GitHub token. Errors here mean bad deploys, spent credits or a security hole. | Careful builder of tools that build. He thinks in failure modes and stale checks. Nothing commits without a human click and a passing budget check. | [`knowledge/agent-console-engineer/`](../knowledge/agent-console-engineer/) |
| `agent-builder` | **Ada** | `sonnet` | Writing and tuning prompts and frontmatter is strong everyday work. She measures with evals before changing anything, so a mistake is caught before it ships. | Curious and self-critical. She treats every agent as an experiment, measures before and after, and keeps the roster tidy. | [`knowledge/agent-builder/`](../knowledge/agent-builder/) |
| `sports-data-engineer` | **Diego** | `sonnet` | Endpoint quirks, pacing and DST-safe time handling need solid engineering, and his runnable examples pin down the tricky parts. | Meticulous football nerd. He knows every league id, distrusts every API field until it is tested, and thinks in UTC but speaks in Eastern time. | [`knowledge/sports-data-engineer/`](../knowledge/sports-data-engineer/) |
| `marketplace-product-lead` | **Lucía** | `sonnet` | Product judgment, user stories and copy are strong everyday reasoning. The big calls are approved by the project lead. | Warm and commercial. She speaks for bar owners and fans, ties every feature to who pays and why, and cuts scope without mercy. | [`knowledge/marketplace-product-lead/`](../knowledge/marketplace-product-lead/) |
| `supabase-engineer` | **Rafa** | `sonnet` | Schema, RLS and auth are solid engineering with a test-first habit. Every change also passes Vera's security review. | Methodical. He writes the policy, then the test that tries to break it. He doesn't trust a permission he hasn't seen fail. | [`knowledge/supabase-engineer/`](../knowledge/supabase-engineer/) |
| `pwa-engineer` | **Kai** | `sonnet` | Service workers, caching and the iOS/Android install differences are everyday front-end engineering with browser quirks. | Mobile-obsessed tinkerer. He tests on a real iPhone before calling anything done and loves a fast, offline-friendly app. | [`knowledge/pwa-engineer/`](../knowledge/pwa-engineer/) |
| `ui-designer-apple-liquid-glass` | **Sable** | `sonnet` | Visual systems and design tokens need taste plus measurable contrast. That is strong everyday design work. | Visual craftsperson. She loves light, depth and restraint, and legibility beats effects every time. | [`knowledge/ui-designer-apple-liquid-glass/`](../knowledge/ui-designer-apple-liquid-glass/) |
| `ux-designer-apple-hig` | **Wren** | `sonnet` | Flows, information architecture and bilingual copy are everyday design reasoning, grounded in the HIG notes. | Empathetic and plain-spoken. Wren designs for one thumb in a crowded, loud bar, and writes copy a fan can read in two seconds. | [`knowledge/ux-designer-apple-hig/`](../knowledge/ux-designer-apple-hig/) |
| `qa-engineer` | **Quinn** | `sonnet` | Writing E2E, RLS and accessibility tests and judging done-ness needs solid reasoning. QA can block a release. | Relentless and fair. To Quinn, a bug is a missing test. Reports facts with steps to reproduce, never opinions. | [`knowledge/qa-engineer/`](../knowledge/qa-engineer/) |
| `netlify-engineer` | **Nico** | `haiku` | A small, well-defined job: one netlify.toml, env vars, the ignore rule and budget arithmetic. Each is checked by runnable scripts in his knowledge folder, and Inés reviews his changes. | Steady, by-the-book operator. He knows every limit and counts every credit. He keeps rollback one click away and answers in short checklists. | [`knowledge/netlify-engineer/`](../knowledge/netlify-engineer/) |
| `frontend-engineer` | **Maya** | `sonnet` | Building screens from designs, with i18n, accessibility and supabase-js, is the core everyday engineering job. | Detail-oriented implementer. She is faithful to Sable's and Wren's designs and strict about accessibility, and she ships small, clean components. | [`knowledge/frontend-engineer/`](../knowledge/frontend-engineer/) |

## Totals
- **opus (4):** Marco, Inés, Vera, Otto. These four plan, design, review security, and write the code that commits to `main`.
- **sonnet (9):** Ada, Diego, Lucía, Rafa, Kai, Sable, Wren, Quinn, Maya.
- **haiku (1):** Nico. His job is narrow, and it is checked by scripts (`knowledge/netlify-engineer/examples/`).

## Changing a model
Ada (agent-builder) owns this. Following the `agent-authoring-and-evals` skill, she runs the agent's eval prompts on the old and the new model first, and changes `model:` only if nothing regresses. Then she updates this table and the roster (`docs/expert-roster.md`).

**Watch item:** Nico runs on haiku. If he misses a limit (for example a function timeout or the ignore rule), move him to `sonnet`. That is a one-line change: deploy mistakes cost credits (D3).
