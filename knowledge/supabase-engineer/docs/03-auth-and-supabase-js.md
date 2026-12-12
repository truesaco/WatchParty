# Supabase Auth (magic link) and supabase-js calls

Sources:
- https://supabase.com/docs/guides/auth/auth-email-passwordless (MDX: https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/auth/auth-email-passwordless.mdx)
- https://supabase.com/docs/reference/javascript/initializing (README: https://github.com/supabase/supabase-js/blob/master/packages/core/supabase-js/README.md)
- https://supabase.com/docs/reference/javascript/auth-getuser (JSDoc in https://github.com/supabase/supabase-js/blob/master/packages/core/auth-js/src/GoTrueClient.ts)
Retrieved: 2026-12-12

## Create the client (browser)

```js
import { createClient } from '@supabase/supabase-js'
const supabase = createClient('https://xyzcompany.supabase.co', 'your-publishable-key')
```

## Magic link sign-in

```js
const { data, error } = await supabase.auth.signInWithOtp({
  email: 'example@email.com',
  options: {
    shouldCreateUser: false,                       // default true: the call signs the user up
    emailRedirectTo: 'https://example.com/welcome', // must be in the Redirect URLs allow list
  },
})
```

- "If the user hasn't signed up, the call signs them up by default. To prevent this, set the `shouldCreateUser` option to `false`."
- Magic links are rate limited per user (one request per configured period) and expire; values are project settings.
- PKCE flow: the email template sends `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`, then `supabase.auth.verifyOtp({ token_hash, type: 'email' })`.

## Server-side identity check (Netlify Functions)

From the `getUser` JSDoc:
- "This method fetches the user object from the database instead of local session."
- "useful for checking if the user is authorized because it validates the user's access token JWT on the server."
- "Should always be used when checking for user authorization on the server. ... `getSession` is insecure on the server."

```js
const { data: { user } } = await supabase.auth.getUser(jwt)
```

From the `getSession` JSDoc: considered low-level since asymmetric signing keys; prefer `getClaims()` or `getUser()`; a session read from cookies or headers "**must not be trusted**".

## Results shape

Every call resolves to `{ data, error }`; it does not throw on API errors. Always check `error` before using `data`.

```js
const { data, error } = await supabase.rpc('venues_for_match', { p_match: id, p_city: 'Miami' })   // D15/D18: direct call, city filter (null = all cities)
const { data: rows, error: e2 } = await supabase.from('matches').select('id, home_team, away_team, kickoff_utc').gte('kickoff_utc', new Date().toISOString()).order('kickoff_utc')
```
