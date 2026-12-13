# Content Security Policy and secrets management

Sources:
- https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html (source: https://github.com/OWASP/CheatSheetSeries/blob/master/cheatsheets/Content_Security_Policy_Cheat_Sheet.md)
- https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy (MDN source: https://github.com/mdn/content/blob/main/files/en-us/web/http/reference/headers/content-security-policy/index.md)
- https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html (source: https://github.com/OWASP/CheatSheetSeries/blob/master/cheatsheets/Secrets_Management_Cheat_Sheet.md)
Retrieved: 2026-12-12

## CSP essentials

- Strict CSP uses nonces or hashes (`script-src 'sha256-…'`), optionally with `'strict-dynamic'` ("CSP level 3 is very widely supported").
- `frame-ancestors` replaces `X-Frame-Options` ("it has been obsoleted by the `frame-ancestors` CSP directive").
- Use `object-src 'none'`; set `base-uri` (`'none'` or `'self'`).
- A static Vite build has no inline scripts, so `script-src 'self'` works without nonces. WatchParty policy (doc 05 §5, the source of truth, updated 2026-12-12 for D22):
  `default-src 'self'; img-src 'self' https://r2.thesportsdb.com https://<project-ref>.supabase.co data:; connect-src 'self' https://<project-ref>.supabase.co; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'`.
  The browser never connects to api.anthropic.com, api.github.com or the TheSportsDB API, so they are **not** in `connect-src`. No `wss://`: Realtime is not used in v1. The host is pinned to our project because `*.supabase.co` would let injected script send data to any attacker's project. The build writes this header per deploy context into `dist/_headers` from `VITE_SUPABASE_URL` (the one project ref in Production, `http://127.0.0.1:54321` locally; no staging or previews in v1, D23); see doc 05 §5 and `knowledge/netlify-engineer/docs/04-headers-csp-and-auth-routes.md`.
- Google OAuth is a top-level navigation, which no CSP directive governs, so it needs no CSP entry. `form-action 'self'` is safe because auth forms submit through supabase-js `fetch` (`connect-src`), never natively.

## Secrets (OWASP)

- Access control: "Enforce the principle of least privilege ... scoped strictly to the specific secrets and operations required for each workload".
- Lifecycle: create with a CSPRNG; distribute over TLS or platform injection; **rotation** "Regularly rotate machine credentials and API keys"; **revocation** "immediately ... upon any suspicion of compromise"; **expiration** with explicit validity.
- WatchParty mapping: Netlify env vars (Functions scope, marked secret) are the injection mechanism; the GitHub token has an expiry and Contents-only scope on one repo; the Anthropic key has a workspace spend limit; secret scan of `dist/` inside `npm run build` (no GitHub Actions CI in v1, D17). Leak drill: revoke in GitHub / Anthropic Console / Supabase → set new value in Netlify → redeploy (costs 15 credits).
