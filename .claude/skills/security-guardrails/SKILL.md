---
name: security-guardrails
description: WatchParty's security rules. Threat model and trust boundaries, prompt-injection defenses, secret handling and scanning, the single fine-grained GitHub token, the Agent Console path allow-list and deny-list, rate and spend limits, admin gate, XSS-safe rendering and security headers/CSP. Use when designing, building or reviewing anything that touches auth, secrets, agents, external APIs or user content.
---

# Security guardrails (details: `docs/06-agent-console.md` §6, `docs/05-architecture.md` §4–5)

## Trust boundaries
Browser (untrusted) → Netlify Functions (trusted, hold the secrets) → Supabase (RLS-enforced) / Claude API / GitHub / TheSportsDB. Anything the browser sends, anything a model outputs, and anything an agent reads (repo files, venue names, specials) is **untrusted data**.

## Secrets
- Server-only, secret-flagged, Functions-scoped env vars: `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `INTERNAL_JOB_SECRET`.
- **Never** in client code, never under a `VITE_`/`PUBLIC_`/`NEXT_PUBLIC_` prefix, never in logs or error responses.
- `npm run build` scans `dist/`, and `propose_change`/Approve scan every proposal, for `sk-ant-`, `github_pat_`, `ghp_`, `sb_secret_` (Supabase secret keys), JWTs (`eyJhbGciOi`) and `SERVICE_ROLE`. Any hit fails the build or the proposal.

## GitHub token (D4)
One fine-grained PAT: only `truesaco/WatchParty`, **Contents: read and write** (Metadata read automatic), **no Workflows** (so `.github/workflows` cannot be changed), with an expiry date and rotation. Used **only** by `agent-approve`. Agent jobs read the bundled snapshot.

## Agent Console path rules (enforced at proposal AND at approval, D6)
```
ALLOW: src/**, public/**, docs/**, tests/**, index.html
DENY : .github/**, .claude/**, .env*, **/*.pem, **/*.key, netlify.toml, netlify/**,
       package.json, package-lock.json, pnpm-lock.yaml, supabase/**,
       public/_headers, public/_redirects, scripts/**,
       docs/decisions.md, docs/scripts/**          (D19)
```
Reject absolute paths, `..`, `//`, backslashes and characters outside `[\w\-./]`, and normalize with `path.posix`. Limits: ≤ 20 files, ≤ 200 KB each, UTF-8 text. **Agents can never change the code that enforces these rules.**

## Admin gate (function auth rule, D22; full spec in doc 06 §6 "Login gate")
- Every function that acts for a user calls `requireUser`/`requireAdmin` (`netlify/functions/_shared/auth.ts`) **on every request**. Every `/api/agent/*` function uses `requireAdmin`.
- They read `Authorization: Bearer <access token>` and verify it with `supabaseAdmin.auth.getUser(token)`. **Never** use `getSession()` on the server, and never decode the JWT without verifying it.
- They load `profiles.role` with the service-role key. The role never comes from the JWT or `user_metadata`, and it is never cached between requests. Fail closed.
- No or invalid token → 401. Wrong role → 403. Both send `Cache-Control: no-store` and a generic body.
- Exceptions: `GET /api/matches` (public, CDN-cached, ignores `Authorization`), and `refresh-matches`, `refresh-matches-background` and `agent-job-background`, which use `INTERNAL_JOB_SECRET` (constant-time compare). `deploy-succeeded` is a Netlify event (origin check to verify, D16).
- Check `Origin`. No MFA in v1 (D5). Approve accepts only a proposal ID, never file contents.
- The browser holds only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. The Google client secret and the SMTP password live only in the Supabase dashboard.

## Limits (D3, D6)
Per admin: 30 chat turns/hour, 10 jobs/day, 20 approvals/day (atomic Supabase counters). Monthly: 10 production deploys, plus an Anthropic Console spend limit. Per job: 25 tool calls, 12 minutes, `max_tokens` caps. TheSportsDB: ≥ 2.1 s between calls.

## Rendering and headers
- Model and user text: plain text or DOMPurify-sanitized Markdown. Diffs as escaped text.
- Headers: `Content-Security-Policy: default-src 'self'; img-src 'self' https://r2.thesportsdb.com https://<project-ref>.supabase.co data:; connect-src 'self' https://<project-ref>.supabase.co; object-src 'none'; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'self'` (written per deploy context into `dist/_headers` by the build from `VITE_SUPABASE_URL`, one exact Supabase host per context: doc 05 §5), `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`, `Permissions-Policy: geolocation=(self), camera=(), microphone=()` (location only after a Near me tap, never sent or stored, D25).

## Review checklist (security-engineer can veto)
- [ ] No secret reachable from the browser or the logs.
- [ ] RLS covers the change. The service role is used only where needed.
- [ ] Inputs validated server-side. Outputs escaped.
- [ ] Allow-list, limits and the deploy budget are intact.
- [ ] New external host? Update the CSP and document why.
