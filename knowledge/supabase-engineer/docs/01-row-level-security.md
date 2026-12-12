# Row Level Security (Supabase)

Source: https://supabase.com/docs/guides/database/postgres/row-level-security (MDX source: https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/database/postgres/row-level-security.mdx)
Retrieved: 2026-12-12

## Grants AND policies (two checks)

- "Grants decide whether a role can run an operation on the table at all. Policies decide which rows that operation applies to. Set both for every table you expose."
- On existing projects a new `public` table "starts with every privilege already granted" to `anon`, `authenticated` and `service_role`. "Adding policies doesn't take those grants back. A table protected only by policies still hands `anon` an insert path if you never revoke the grant."
- `service_role`: "Full access. It bypasses RLS, so keep it server-side".

## Policy per operation (quoted SQL)

```sql
alter table profiles enable row level security;
grant select, insert, update, delete on table profiles to authenticated;

create policy "Users can view their own profile." on profiles for select
to authenticated
using ( (select auth.uid()) = user_id );

create policy "Users can create their own profile." on profiles for insert
to authenticated
with check ( (select auth.uid()) = user_id );

create policy "Users can update their own profile." on profiles for update
to authenticated
using ( (select auth.uid()) = user_id )       -- checks the existing row
with check ( (select auth.uid()) = user_id ); -- checks the resulting row
```

- "If no `with check` expression is defined, the `using` expression decides both which rows are visible and which new rows are allowed."
- `to anon using ( true )` "grants every unauthenticated visitor read access to every row" — only for truly public data.
- Views bypass RLS by default (created as `postgres`); expose views carefully (`security_invoker`).

## Performance

- Wrap helpers in `select`: `using ( (select auth.uid()) = user_id )`. "Wrapping the function causes an `initPlan` to be run by the Postgres optimizer, which allows it to 'cache' the results per-statement". Only valid when the result does not depend on the row.
- Specify roles with `to authenticated` so the policy is skipped for `anon`.
- Index the columns used in policies (e.g. `owner_id`).

## Helper functions

- `auth.uid()` returns the requester's user ID; `null` when the JWT has no `sub` (every `anon` request). **Never** add `or auth.uid() is null` — "every request without a user ID reads every row".
- `auth.jwt()`: `raw_user_meta_data` "can be updated by the authenticated user ... It is not a good place to store authorization data." `raw_app_meta_data` "cannot be updated by the user". "A JWT is not always up-to-date" until refreshed.

## Security definer functions

```sql
create function private.has_good_role()
returns boolean
language plpgsql
security definer -- will run as the creator
set search_path = '' -- every name inside must be schema-qualified
as $$
begin
  return exists (
    select 1 from public.roles_table
    where (select auth.uid()) = user_id and role = 'good_role'
  );
end;
$$;
```

- "Set `search_path = ''` on every `security definer` function and schema-qualify the names inside it."
- **Caution:** "A `security definer` function in an exposed schema is callable over the Data API with the creator's privileges. Never create one in a schema listed under "Exposed schemas"". WatchParty consequence: helper functions such as `is_admin()` belong in a `private` schema; the admin RPCs that *are* meant to be called (`admin_set_featured`, `admin_set_role`) must check the caller's role as their first statement.

## Testing policies (pgTAP)

| Denied by | Postgres | Assert with |
|---|---|---|
| A missing grant | raises `42501` | `throws_ok` |
| A `with check` violation | raises `42501` | `throws_ok` |
| A `using` clause filtering the row out | raises nothing, matches zero rows | `is_empty` over the statement with `returning`, then a read proving the target row is intact |

"Never prove an allowed write with `lives_ok`. It passes when the write matched zero rows." Switch identity with `set local role` and `set local request.jwt.claim.sub`.

## Bypassing RLS

"Use a secret key for administrative tasks that need to bypass RLS." "A secret key bypasses RLS only when the request carries no user access token."
