# Headers, the per-context CSP, and auth routes (D22, F5)

Retrieved: 2026-12-13. **Netlify's docs were not reachable from this session on 2026-12-13** (the agent proxy refused docs.netlify.com with 403), so every Netlify behaviour below is **to verify**. Do not change the build on these claims until the test in §4 passes on the first production deploy (Deploy Previews are off, D23).

**Decision: [ADR 0002](../../../docs/adr/0002-all-headers-in-generated-headers-file.md) (accepted 2026-12-13).** Every response header comes from one generated file, `dist/_headers`, written by `scripts/write-csp.mjs`. `netlify.toml` has **no `[[headers]]`**. That replaces the split plan that used to be here (CSP in `dist/_headers`, other headers in `netlify.toml`). §2 is therefore resolved, and the `netlify.toml` header snippet in §3 is no longer used. The rest of this note is still valid for the `/auth/*` test and fallbacks.

Supabase's redirect-URL rules are sourced: `knowledge/security-engineer/docs/04-supabase-auth-password-oauth.md` (Supabase MDX, retrieved 2026-12-13).

## 1. Why the CSP is generated (F5)

`connect-src` and `img-src` pin one exact Supabase host (D22). v1 has one project and no previews (D23), so the host differs only between production and a local build:

| Context | `VITE_SUPABASE_URL` | Host in CSP |
|---|---|---|
| Production (`main`) | production project | `https://<prod-ref>.supabase.co` |
| Local `supabase start` (`netlify dev`, local build) | `http://127.0.0.1:54321` | `http://127.0.0.1:54321` |

A static `Content-Security-Policy` in `netlify.toml` cannot carry both values. The chosen fix is a build step, `scripts/write-csp.mjs`, run after `vite build` in `npm run build`:
1. Read `VITE_SUPABASE_URL` from the build environment.
2. Accept `https://<ref>.supabase.co`. Accept `http://127.0.0.1:54321` only on a local build (outside Netlify). Otherwise exit non-zero, so the build (and the deploy) fails closed.
3. Write `dist/_headers` with one `/*` block: the full CSP for that host, from `docs/05-architecture.md` §5.
4. The same generated file carries every other header block (ADR 0002): `/*` security headers, `/auth/*`, `/sw.js`, the manifest and `/assets/*`. `netlify.toml` has no `[[headers]]`, so there is one source for all headers.

Why not `[context.deploy-preview]` header overrides: the support for header blocks inside context tables is not sourced. Why not a `public/_headers` file: it is on the D6/D19 deny-list and would hold one static host.

The file is written into the publish directory (`dist`) after `vite build`. We keep no `public/_headers`, so nothing else writes that file.

Build-time variables used: `VITE_SUPABASE_URL` (Builds scope, per context, not secret, D21). `VITE_*` values are public by design, so the CSP host is not a secret.

## 2. Merging headers (resolved by ADR 0002; one remaining question)

There is no `_headers`/`netlify.toml` merge any more, because `netlify.toml` has no headers. The open question is inside `dist/_headers`: `/*` and `/auth/*` both set `Referrer-Policy`, so on `/auth/reset` two values match. Netlify's rule for combining matching blocks is **not sourced**. The `curl -sI` test in §3 and §4 shows which value arrives. If `no-referrer` loses, ADR 0002's fallback applies: move `Referrer-Policy` out of `/*` into the explicit non-auth paths, or add `<meta name="referrer" content="no-referrer">` on the auth pages.

## 3. `/auth/*` headers and SPA rewrites (to verify)

`dist/_headers` (written by `scripts/write-csp.mjs`, doc 05 §5, ADR 0002):
```
/auth/*
  Cache-Control: no-store
  Referrer-Policy: no-referrer
```
And the SPA fallback `/* /index.html 200` in `netlify.toml`.

**Not sourced:** whether Netlify matches a `_headers` path against the requested URL (`/auth/reset`) when the response is a rewrite of `/index.html`. Our working assumption is yes, but it is unverified.

**Test:** (no Deploy Previews in v1, D23: on the first production deploy) `curl -sI "<site>/auth/reset?token_hash=x&type=recovery"` must show `Cache-Control: no-store` and `Referrer-Policy: no-referrer`. Also check `curl -sI "<preview>/"` (no `no-store`). Record the result in this file.

**Fallbacks if the test fails:**
- A `<meta name="referrer" content="no-referrer">` tag on the auth pages covers `Referrer-Policy` only. Browsers ignore `<meta http-equiv="Cache-Control">`, so there is **no meta-tag fix for `no-store`**.
- Setting `no-store` on `/index.html` is **not** a clean fix. It would apply to the home page and every route, and it still depends on whether Netlify applies header rules to a rewritten request.
- The reliable fix is a real file per auth route: the build step copies `dist/index.html` to `dist/auth/reset/index.html` and `dist/auth/callback/index.html`. The `/auth/*` rule then matches a file, not a rewrite. (Whether a static file takes precedence over the SPA rewrite: **to verify**. Netlify's usual behaviour is that real files win over rewrites.) Add the file paths to the build, not to `public/`.

## 4. Verify (checklist; no Deploy Previews in v1, D23: use a local production-like build where possible, else the first production deploy batched with a real change)

- [ ] `curl -sI <site>/` shows exactly one `Content-Security-Policy` containing the project host, and no `*.supabase.co` wildcard.
- [ ] Same response has `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`, `Permissions-Policy: geolocation=(), camera=(), microphone=()`.
- [ ] `curl -sI <site>/auth/reset` has `Cache-Control: no-store` and `Referrer-Policy: no-referrer` (§3).
- [ ] Browser console shows no CSP violation during sign-in and reset.
- [ ] A production build (`VITE_SUPABASE_URL` = production) shows the production host only.
- [ ] A build with `VITE_SUPABASE_URL=http://example.com` fails (fail-closed check).

A production deploy used for these checks costs 15 credits (D3), so batch it with a real change. (Deploy Previews would cost 0, `knowledge/netlify-engineer/docs/02-credits-and-free-plan.md`, but they are off in v1 because there is no staging project, D23.)

## 5. Supabase redirect URLs per context (sourced)

Supabase rules, from the security note above:
- `redirectTo` that is missing or not allowed falls back to the site root (if allowed), else the Site URL. So a missing entry lands on the home page, not an error.
- Wildcards: `*` does not cross `.` or `/`; `**` matches anything.
- Production: "setting the exact redirect URL path for your site URL in production".

Per context (doc 05 §7, ruling by security-engineer):
- Production project: `https://<production URL>/auth/reset` and `https://<production URL>/auth/callback`, exact, no localhost.
- No staging project and no preview entries in v1 (D23). If previews are turned on later, they get their own project with `https://deploy-preview-*--<site>.netlify.app/**`.
- Local `supabase start`: localhost entries in the local stack's own auth config (supabase-engineer).
