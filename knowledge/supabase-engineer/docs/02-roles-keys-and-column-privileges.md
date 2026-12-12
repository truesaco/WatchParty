# Postgres roles, API keys, column privileges and RBAC claims (Supabase)

Sources:
- https://supabase.com/docs/guides/database/postgres/roles (MDX: https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/database/postgres/roles.mdx)
- https://supabase.com/docs/guides/api/api-keys (MDX: https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/getting-started/api-keys.mdx)
- https://supabase.com/docs/guides/database/postgres/column-level-security (MDX: .../database/postgres/column-level-security.mdx)
- https://supabase.com/docs/guides/database/postgres/custom-claims-and-role-based-access-control-rbac (MDX: .../api/custom-claims-and-role-based-access-control-rbac.mdx)
Retrieved: 2026-12-12

## Built-in roles (quoted)

- `postgres`: "The default Postgres role. This has admin privileges."
- `anon`: "the role which the API (PostgREST) will use when a user _is not_ signed in."
- `authenticator`: validates a JWT, then "change[s] into" the role from the JWT.
- `authenticated`: used "when a user _is_ signed in."
- `service_role`: "used by the API (PostgREST) to bypass Row Level Security."

## API keys

| Where the code runs | Key | Why |
|---|---|---|
| "Anything you ship: browser, mobile app, CLI, script" | Publishable key (`sb_publishable_...`, legacy `anon` JWT) | "Anyone can read it, so it only reaches what Row Level Security allows" |
| "Anything you control: server, Edge Function, cron job" | Secret key (`sb_secret_...`, legacy `service_role` JWT) | "It bypasses Row Level Security, so it must never leave your control" |

- Publishable key → `anon` role (or `authenticated` once a user JWT is attached); secret key → `service_role` ("Policies never apply to a secret key").
- "A secret key doesn't work in a browser. Supabase matches on the `User-Agent` header and returns HTTP 401 Unauthorized."
- Legacy `anon`/`service_role` keys keep working until disabled; new secret keys are recommended.
- WatchParty: the Netlify env var `SUPABASE_SERVICE_ROLE_KEY` may hold either a legacy `service_role` JWT or an `sb_secret_...` key; it exists only in Functions. The browser gets only `VITE_SUPABASE_URL` + the publishable key.

## Column privileges

- Caution: "This is an advanced feature. We do not recommend using column-level privileges for most users. Instead, we recommend using RLS policies in combination with a dedicated table for handling user roles."
- "Restricted roles cannot use the wildcard operator (`*`) on the affected table" — `select('*')` fails; list columns.

```sql
revoke update on table public.posts from authenticated;
grant update (title, content) on table public.posts to authenticated;
```

WatchParty uses this once: `profiles` update is granted on `display_name` only, so a user cannot change their own `role`. Venue admin-only columns (`status`, `is_featured`, `featured_until`) are protected by a trigger instead, because owners must update other venue columns.

## RBAC with custom claims

The guide stores roles in `public.user_roles (user_id, role app_role)`, adds them to the JWT with a **Custom Access Token Hook** (`public.custom_access_token_hook(event jsonb)` sets `claims.user_role`), and grants execute only to `supabase_auth_admin`. Policies then call an `authorize(...)` function. WatchParty v1 keeps the role in `profiles.role` and checks it in a security definer helper instead (simpler, always current; the JWT is "not always up-to-date").
