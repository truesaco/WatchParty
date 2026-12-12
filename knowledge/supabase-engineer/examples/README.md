# Supabase examples: how to run

- `03-server-auth-gate.mjs`: `node knowledge/supabase-engineer/examples/03-server-auth-gate.mjs`
- SQL examples need Postgres 16 (+ `pgcrypto`/`gen_random_uuid`, built in on PG13+). On a **fresh** database:
  `psql -v ON_ERROR_STOP=1 -f docs/scripts/supabase-auth-stub.sql -f knowledge/supabase-engineer/examples/01-owner-only-venues-rls.sql`
  (if the roles `anon`/`authenticated`/`service_role` already exist in the cluster, drop the `create role` line of the stub).
- Each SQL example runs inside `begin … rollback`, uses `assert` in `do` blocks, and prints `OK: …` when every check passes.

Verified 2026-12-12 on PostgreSQL 16: all three print OK.
