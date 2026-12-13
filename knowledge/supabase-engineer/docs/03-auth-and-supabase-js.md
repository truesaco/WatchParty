# Supabase Auth (email + password, Google) and supabase-js calls

WatchParty uses email + password and Continue with Google (D22). Magic link is not used. Email confirmation is OFF in v1, and there is no invite.

Sources:
- https://supabase.com/docs/guides/auth/passwords (MDX: https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/auth/passwords.mdx) — read 2026-12-12
- https://supabase.com/docs/reference/javascript/initializing (README: https://github.com/supabase/supabase-js/blob/master/packages/core/supabase-js/README.md)
- https://supabase.com/docs/reference/javascript/auth-getuser (JSDoc in https://github.com/supabase/supabase/blob/master/packages/core/auth-js/src/GoTrueClient.ts)
- Google: https://supabase.com/docs/guides/auth/social-login/auth-google — **could not be retrieved on 2026-12-12** (host blocked). Everything marked "to verify" below comes from memory, not from the source.

Retrieved: 2026-12-12

## Create the client (browser)

```js
import { createClient } from '@supabase/supabase-js'
const supabase = createClient('https://xyzcompany.supabase.co', 'your-publishable-key')
```

## Sign up and log in (email + password), from the passwords guide

```js
const { data, error } = await supabase.auth.signUp({
  email: 'valid.email@supabase.io',
  password: 'example-password',
  options: { emailRedirectTo: 'https://example.com/welcome' },   // only used when a confirmation email is sent; must be in the Redirect URLs allow list
})

const { data, error } = await supabase.auth.signInWithPassword({
  email: 'valid.email@supabase.io',
  password: 'example-password',
})
```

- Source: "Email authentication is enabled by default." "You can configure whether users need to verify their email to sign in. On hosted Supabase projects, this is true by default." So for D22 **turn "Confirm email" off** on the Auth Providers page (Authentication > Providers > Email). The guide's sign-up text assumes confirmation is on.
- With confirmation off, `signUp` returns a session directly (to verify: `data.session` is non-null). Check `error` and handle "user already registered" (to verify the exact message/code; with confirmation off Supabase may return an error for an existing email).
- The `handle_new_user` trigger creates the `fan` profile on the `auth.users` insert, for password and Google sign-ups. Sign-up options `data: { full_name }` land in `raw_user_meta_data` (to verify); it is user-editable, so the database never reads a role from it.

## Forgot and reset password

1. "Forgot password" page (public): 

```js
await supabase.auth.resetPasswordForEmail('valid.email@supabase.io', {
  redirectTo: 'https://example.com/account/update-password',   // must be in the Redirect URLs allow list
})
```

Source note: "To prevent user enumeration, `resetPasswordForEmail()` doesn't reveal whether an account exists for the given email address. When no user is associated with the address, Supabase Auth won't send an email, though the method still returns without an error." Show the same "If that email has an account, we sent a link" message every time.

2. The user clicks the email link and lands on the redirect page, now with a session (implicit flow, the JavaScript default per the guide: "The implicit flow is the default in JavaScript and Dart"). The guide says the change-password page "should be accessible only to authenticated users". Listening for the `PASSWORD_RECOVERY` event in `onAuthStateChange` is the usual way to know the page was opened from a recovery link (to verify against the auth-onauthstatechange reference).
3. On that page:

```js
const { data, error } = await supabase.auth.updateUser({ password: 'new_password' })
```

- The PKCE flow variant (SSR) changes the email template to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/account/update-password` and verifies with `verifyOtp`. A client-only static site does not need it.
- Email sending: "The Supabase platform comes with a default email-sending service for you to try out", with a low hourly rate limit and best-effort availability; "For production use, you should consider configuring a custom SMTP server." Reset emails depend on it.
- Locally the Supabase CLI captures emails in Mailpit (guide, "Local development with Mailpit").

## Continue with Google (to verify: not read from the source)

```js
const { data, error } = await supabase.auth.signInWithOAuth({
  provider: 'google',
  options: { redirectTo: 'https://example.com/account' },   // must be in the Redirect URLs allow list (to verify)
})
```

- The browser is redirected to Google, then to Supabase's callback `https://<project-ref>.supabase.co/auth/v1/callback`, then back to `redirectTo` with a session (to verify).
- Setup (to verify in the Google guide): create a Google Cloud OAuth client ("Web application"), add the Supabase callback URL above as an authorized redirect URI, then paste the Client ID and Client Secret into Authentication > Providers > Google. **The client secret lives only in the Supabase dashboard**, never in the repo, Netlify env vars for the browser, or `VITE_*`.
- Profile data: Google sign-ups carry `full_name`, `name`, `avatar_url` in `raw_user_meta_data` (to verify). The trigger uses `full_name`, then `name`, then the email prefix.
- Identity linking (a Google sign-in with the same email as an existing password account): behaviour and setting names are to verify before launch.
- Redirect allow list (doc 05 §7, D22): the production project gets the exact `/auth/reset` and `/auth/callback` URLs only, with no localhost and no wildcards. There is no staging project (D23); localhost goes only in the local stack's `supabase/config.toml`. Wildcard rules are sourced in `knowledge/security-engineer/docs/04-supabase-auth-password-oauth.md`. Sign-in page itself is in docs/08 or doc 05; this note covers the database side.

## Log out

```js
const { error } = await supabase.auth.signOut()    // to verify default scope: current session only
```

## Server-side identity check (Netlify Functions)

From the `getUser` JSDoc:
- "This method fetches the user object from the database instead of local session."
- "useful for checking if the user is authorized because it validates the user's access token JWT on the server."
- "Should always be used when checking for user authorization on the server. ... `getSession` is insecure on the server."

```js
const { data: { user } } = await supabase.auth.getUser(jwt)
```

Then read `profiles.role` with the service-role client. Never take the role from `user_metadata` or from the JWT body.

From the `getSession` JSDoc: considered low-level since asymmetric signing keys; prefer `getClaims()` or `getUser()`; a session read from cookies or headers "**must not be trusted**".

## Results shape

Every call resolves to `{ data, error }`; it does not throw on API errors. Always check `error` before using `data`.

```js
const { data, error } = await supabase.rpc('venues_for_match', { p_match: id, p_city: 'Miami' })   // D15/D18: direct call, city filter (null = all cities)
const { data: rows, error: e2 } = await supabase.from('matches').select('id, home_team, away_team, kickoff_utc').gte('kickoff_utc', new Date().toISOString()).order('kickoff_utc')
```
