# Supabase Auth: passwords, identity linking, rate limits, redirect URLs, SMTP (for D22)

Sources (MDX sources of the Supabase docs, master branch):
- https://supabase.com/docs/guides/auth/password-security (source: https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/auth/password-security.mdx)
- https://supabase.com/docs/guides/auth/passwords (…/guides/auth/passwords.mdx)
- https://supabase.com/docs/guides/auth/identities and …/auth-identity-linking (…/guides/auth/identities.mdx, …/auth-identity-linking.mdx)
- https://supabase.com/docs/guides/auth/rate-limits (…/guides/auth/rate-limits.mdx + apps/docs/content/_partials/auth_rate_limits.mdx)
- https://supabase.com/docs/guides/auth/redirect-urls (…/guides/auth/redirect-urls.mdx)
- https://supabase.com/docs/guides/auth/auth-smtp (…/guides/auth/auth-smtp.mdx)
Retrieved: 2026-12-13. Not retrieved: the Google provider guide (path not found). The Google items below are **to verify**.
How WatchParty applies this: `docs/05-architecture.md` §8.

## Passwords (password-security.mdx)
- "Set a large minimum password length. Anything less than 8 characters is not recommended."
- Required-character classes are configurable. We don't use them (length beats composition).
- Leaked passwords: uses "HaveIBeenPwned.org Pwned Passwords API". "Leaked password protection is available on the Pro Plan and above."
- Stored as bcrypt hashes in `auth.users.encrypted_password`.
- Stronger rules apply at sign-in too: weak existing passwords get `WeakPasswordError` on `signInWithPassword`.
- Optional: "Require current password when changing password" (`updateUser({ current_password, password })`), and reauthentication with a nonce for sessions older than 24 h.

## Reset (passwords.mdx)
- "To prevent user enumeration, `resetPasswordForEmail()` doesn't reveal whether an account exists ... Supabase Auth won't send an email, though the method still returns without an error."
- `resetPasswordForEmail(email, { redirectTo })`: the redirect "needs to be configured in your redirect URLs". Then "collect the user's new password and call `updateUser`".
- In JavaScript the implicit flow is the default. PKCE needs a token exchange. The sign-up template pattern is `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`.

## Identity linking (identities.mdx)
- "Supabase Auth automatically links identities with the same email address to a single user."
- "Linking an identity to a user with an unverified email address could lead to pre-account takeover attacks. To prevent this, when Auth can link a new identity to an existing user, it removes any other unconfirmed identities linked to that user."
- Manual linking (`linkIdentity`) is beta. To unlink, the user must be signed in and have at least two identities.
- To verify: whether "Confirm email" OFF auto-confirms password sign-ups. If it does, the removal above does not protect us.

## Rate limits (rate-limits.mdx + partial)
- Per IP: sign-ups and sign-ins (`/signup`, `/recover`, `/resend`, `/magiclink`, `/otp`, `/user`), `/verify`, and `/token` ("password, refresh token, ID token, and PKCE grants"). Token bucket, "Most buckets have a maximum capacity of 30 requests".
- Per user: password reset (`/recover`) and signup-confirmation windows.
- Emails: a project-wide hourly cap with built-in SMTP, configurable with custom SMTP.
- Default numbers come from a config file that the MDX doesn't include: **to verify in the dashboard**.
- IP forwarding (`Sb-Forwarded-For`) needs a secret key. We don't need it, because the browser calls Auth directly.

## Redirect URLs (redirect-urls.mdx)
- When `redirectTo` is missing or not allowed, Auth falls back to the request's site root (if allowed), else the Site URL.
- Wildcards: `*` doesn't cross the separators `.` and `/`, and `**` matches anything. Netlify example: `https://**--my_org.netlify.app/**`.
- "we recommend setting the exact redirect URL path for your site URL in production."

## SMTP (auth-smtp.mdx)
- The built-in SMTP "is not meant for production use", and "Supabase Auth will refuse to deliver messages to addresses that are not part of the project's team".
- Custom SMTP or the Send Email hook "Both work on the Free Plan". Turning on custom SMTP in the Dashboard sets the email limit to 30 per hour.
- Consequence for D22: password reset needs custom SMTP before real users rely on it.

## Server-side checks (from supabase-engineer note 03, getUser JSDoc)
- `getUser` "validates the user's access token JWT on the server". "`getSession` is insecure on the server."
