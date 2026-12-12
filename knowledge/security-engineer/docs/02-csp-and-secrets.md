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
- A static Vite build has no inline scripts, so `script-src 'self'` works without nonces. WatchParty policy (doc 05):
  `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https://www.thesportsdb.com https://r2.thesportsdb.com; connect-src 'self' https://<project>.supabase.co wss://<project>.supabase.co; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'`.
  The browser never connects to api.anthropic.com or api.github.com, so they are **not** in `connect-src`.

## Secrets (OWASP)

- Access control: "Enforce the principle of least privilege ... scoped strictly to the specific secrets and operations required for each workload".
- Lifecycle: create with a CSPRNG; distribute over TLS or platform injection; **rotation** "Regularly rotate machine credentials and API keys"; **revocation** "immediately ... upon any suspicion of compromise"; **expiration** with explicit validity.
- WatchParty mapping: Netlify env vars (Functions scope, marked secret) are the injection mechanism; the GitHub token has an expiry and Contents-only scope on one repo; the Anthropic key has a workspace spend limit; secret scan of `dist/` in CI. Leak drill: revoke in GitHub / Anthropic Console / Supabase → set new value in Netlify → redeploy (costs 15 credits).
