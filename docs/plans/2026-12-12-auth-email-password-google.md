# Plan: Supabase Auth with email/password + Google (D22) — design and SQL only

Owner: orchestrator (Marco). Approved by the project lead: 2026-12-12.
Status: **planned, not started** — the orchestrator ran as a subagent without the Agent tool, so no expert could be started. Run this plan from a main-thread team session (`claude --agent orchestrator`), or have the main thread start the experts below with these briefs.

## Goal
Replace magic-link with email/password (sign up, log in, log out, forgot/reset) plus **Continue with Google** (`signInWithOAuth({ provider: 'google' })`). No invite, email confirmation **off** in v1. Roles stay `fan` (default) / `owner` / `admin`. Design, docs and SQL only: **no `src/`, `netlify/`, `package.json`, `netlify.toml`.**

## Intake findings (orchestrator)
- No conflict with D1–D21. D21.4 (`admin_set_role` refuses admin) already covers "admins only via SQL". D5 (no MFA) unchanged.
- Magic-link mentions to replace: `docs/05-architecture.md:106`, `docs/07-testing-and-accessibility.md:54`, `docs/01-use-case.md:32`, `.claude/skills/supabase-data-auth-rls/SKILL.md:28`, `.claude/agents/supabase-engineer.md:28`, `knowledge/supabase-engineer/docs/03-auth-and-supabase-js.md` (whole note), `knowledge/security-engineer/docs/01-owasp-top10-and-xss.md:18`, `knowledge/ux-designer-apple-hig/examples/02-owner-onboarding.md:5`.
- **Build-ignore rule:** the documented rule (`docs/05-architecture.md:73`, `knowledge/netlify-engineer/docs/03-…ignore.md:55`, `knowledge/netlify-engineer/examples/01-ignore-rule-test.sh`, D3 rule 2, netlify-platform skill, CLAUDE.md) excludes only `docs`, `.claude`, `CLAUDE.md`, `*.md`, `knowledge`. **`supabase/**` counts as an app change under it** and would cost a deploy once `netlify.toml` exists. Proposal (needs lead OK because D3 rule 2 text changes): add `':(exclude)supabase'` everywhere the rule is written — migrations are applied by hand to Supabase and never change `dist/`. Today there is no `netlify.toml`; if a Netlify site is already linked to the repo, *every* push to `main` builds (no ignore rule at all). netlify-engineer must confirm whether a site is linked before the push.

## Waves and deploy cost
One batched commit, docs + SQL only → **0 production deploys** if the ignore rule covers `supabase/` (or no site is linked); **1** otherwise.

### Wave 1 (parallel)
| # | Owner | Goal | May touch | Acceptance |
|---|---|---|---|---|
| T1 | supabase-engineer | `supabase/migrations/20261212000000_auth_profiles_roles.sql` (whole doc 03 schema: enum, profiles + sign-up trigger incl. Google users, venues incl. D21 website check, venue_matches, matches, RLS, `is_admin`/`owns_venue`, protect trigger, admin RPCs incl. D21 admin refusal, `venues_for_match`, `venue_cities`); `…000001_agent_console.sql` for doc 06 §7 tables; `supabase/manual/promote-admin.sql` (+ demote, warnings); doc 03 points at the migration as source of truth; extend `docs/scripts/rls-smoke.sql` (read-own profile, cannot update role, admin reads all, Google-shaped `auth.users` insert → profile role `fan`) and the stub if needed. Run on Postgres 16, paste output. | `supabase/**`, `docs/03-*`, `docs/scripts/**`, supabase skill + agent line + `knowledge/supabase-engineer/**` | All asserts pass; migration == doc 03 (or doc 03 references it); no secrets |
| T2 | ux-designer-apple-hig | Auth flows + screens spec (sign up, log in, log out, forgot, reset page, Google button, errors, EN/ES copy, a11y) as a new doc section; fix own magic-link example | `docs/` auth section (new `docs/08-auth-flows.md` or doc 05 §), `knowledge/ux-designer-apple-hig/**` | Every flow + error state, both languages, HIG |
| T3 | netlify-engineer | Env var table (browser: URL + publishable key only), redirect URLs per context (prod, Deploy Preview wildcard, localhost), build-ignore question above | `docs/05-*` §4/§7, `knowledge/netlify-engineer/**`, netlify-platform skill | Answers whether a site is linked; ignore rule proposal |
| T4 | security-engineer | Draft review: D22 text, G9 settings (site URL/allow-list, Google OAuth client + callback `https://<project>.supabase.co/auth/v1/callback`, client secret only in Supabase dashboard, password min length, built-in rate limits, reset redirect page, identity linking — mark "to verify"), function auth rule (`getUser(jwt)` + `profiles.role` every request; exceptions `/api/matches`, refresh with `INTERNAL_JOB_SECRET`), CSP/`form-action` reasoning, SW network-only for auth | `docs/05-*` §5, security knowledge/skill | Written findings + required changes |

### Wave 2
- T5 orchestrator: write **D22** + Future improvement (confirmation on before launch, CAPTCHA, sign-up rate limits) + README summary, using T4's text. Update build plan (doc 06 §8, doc 03, doc 05 checklists).
- T6 qa-engineer: auth test plan in doc 07 (pgTAP/RLS, function 401/403, Playwright sign-up/login/logout/reset with mocked/local Auth, Google button presence + redirect URL, axe), replace journey 2 inbucket step; DoD gate.

### Wave 3 (gates, parallel)
- security-engineer: verdict on the full `git diff`. qa-engineer: DoD verdict + re-run of psql output.

### Commit
Fetch `origin main`, check ancestry, one commit, push `HEAD:main` and the branch. No force-push.
