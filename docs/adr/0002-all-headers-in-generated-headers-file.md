# 0002 — All response headers come from one generated `dist/_headers`

- Status:** Accepted (orchestrator, 2026-12-13) by the architect, 2026-12-13 (v1 build wave 1). Needs orchestrator review; no change to `decisions.md`.
- Related: D3, D22 (F5: per-context CSP), D23, doc 05 §5, doc 04 §4, `knowledge/netlify-engineer/docs/04-headers-csp-and-auth-routes.md` §2

## Context and Problem Statement

The CSP must be generated at build time (one exact Supabase host per context), so `scripts/write-csp.mjs` writes it into `dist/_headers`. The other headers (Referrer-Policy, nosniff, Permissions-Policy, `/auth/*` no-store + no-referrer, `/sw.js` no-cache, manifest type, immutable assets) were planned for `netlify.toml`. How Netlify merges `_headers` with `netlify.toml` for the same path is not sourced. Where should the other headers live?

## Considered Options

* Split: CSP in `dist/_headers`, everything else in `netlify.toml`
* One source: `write-csp.mjs` writes every header block into `dist/_headers`; `netlify.toml` has no `[[headers]]`

## Decision Outcome

Chosen option: "One source", because it removes the unsourced merge question for `/*` (the fallback the Netlify note already names), keeps every header in one reviewed, unit-tested file, and stays on the agent deny-list (`scripts/**`, D6/D19).

### Consequences

* Good, because one place to read and test (`tests/unit/write-csp.test.ts`), and the build fails closed if the Supabase host is wrong.
* Good, because no duplicate header names come from two sources.
* Bad, because `/auth/*` and `/*` both set `Referrer-Policy` in the same file. Which value wins on `/auth/reset` is **to verify** with `curl -sI` on the first production deploy (the existing checklist). If both are combined, the browser uses the last valid token; if `no-referrer` loses, move `Referrer-Policy` out of `/*` into explicit non-auth paths or add `<meta name="referrer" content="no-referrer">` on the auth pages.
* Bad, because `netlify dev` may not apply `dist/_headers` the same way as production (to verify, not a blocker).
