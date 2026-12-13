# OWASP Top 10 (2025) and XSS prevention

Sources:
- https://owasp.org/Top10/2025/ (source: https://github.com/OWASP/Top10/blob/master/2025/docs/en/index.md)
- https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html (source: https://github.com/OWASP/CheatSheetSeries/blob/master/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.md)
Retrieved: 2026-12-12

## OWASP Top 10:2025 → where it bites WatchParty

| ID | Category | WatchParty hot spot |
|---|---|---|
| A01:2025 | Broken Access Control | RLS on every table; owner edits only own venue; admin RPCs check role; `/api/agent/*` admin gate |
| A02:2025 | Security Misconfiguration | Netlify env var scopes; CSP and headers; Supabase grants left open to `anon` |
| A03:2025 | Software Supply Chain Failures | agents cannot touch `package*.json`; lockfile; `npm audit` in the development session (no GitHub Actions CI in v1, D17) |
| A04:2025 | Cryptographic Failures | HTTPS only; tokens never in client bundle |
| A05:2025 | Injection | XSS from venue specials / agent output; SQL only via PostgREST/RPC params; **prompt injection** |
| A06:2025 | Insecure Design | Approve flow, deploy budget, spend caps designed in |
| A07:2025 | Authentication Failures | email + password (min 12, no leaked-password check on Free) and Google (D22); open sign-up, confirmation off in v1 (accepted risk); `getUser(token)` + `profiles.role` on every function request; MFA is a future item (D5). See note 04 |
| A08:2025 | Software or Data Integrity Failures | approve sends only a proposal ID; server re-validates before commit |
| A09:2025 | Security Logging and Alerting Failures | log approvals, denials, rate-limit hits (no secrets) |
| A10:2025 | Mishandling of Exceptional Conditions | generic errors to the browser; fail closed when budget/limits can't be read |

## XSS rules (cheat sheet)

- Prefer **safe sinks**: "refactor your code to remove references to unsafe sinks like innerHTML, and instead use textContent or value". Safe examples quoted: `elem.textContent = dangerVariable;`, `elem.insertAdjacentText("beforeend", dangerVariable);`, `elem.setAttribute(safeName, dangerVariable);`, `formfield.value = dangerVariable;`, `document.createTextNode(dangerVariable);`, `elem.innerHTML = DOMPurify.sanitize(dangerVar);`.
- `document.createElement()` "is not a text sink": allow-list the tag name.
- URLs: "use `encodeURIComponent()` to encode each untrusted query parameter value", then attribute-encode; quote attributes. Also validate the scheme — `javascript:` in an `href` is a classic sink. WatchParty builds directions links only from numbers (lat/lng) and an allow-listed host (Google/Apple Maps).
- HTML sanitization: "OWASP recommends DOMPurify"; don't modify after sanitizing; keep it patched.
- Anti-pattern: "Sole Reliance on Content-Security-Policy (CSP) Headers" — CSP is defense in depth, not the fix.
