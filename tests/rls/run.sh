#!/usr/bin/env bash
# Runs every SQL test on a throwaway local Postgres 16 (no Docker, no Supabase, never the live project).
#   bash tests/rls/run.sh            (root: the cluster runs as the `postgres` OS user; otherwise as you)
# Each suite gets a fresh database: auth stub -> supabase/migrations/*.sql in order -> the suite.
#   smoke  docs/scripts/rls-smoke.sql        exactly 18 expected psql errors
#   admin  tests/rls/admin-d23-d24.sql       exactly 0 errors, prints ALL ADMIN D23/D24 TESTS PASSED
#   seed   supabase/manual/seed-demo-venues.sql run twice (idempotent) + tests/rls/seed-demo.sql   0 errors
#   promote supabase/manual/promote-admin.sql refuses a user with no Google identity (1 expected error), accepts one with Google (0)
#   noadmin the seed on a database without an admin fails with the "No admin profile found" message (1 expected error)
set -uo pipefail
cd "$(dirname "$0")/../.."
BIN=${PGBIN:-/usr/lib/postgresql/16/bin}
S=${WP_PG_DIR:-/var/tmp/wp-pg}
PORT=${WP_PG_PORT:-5499}
if [ "$(id -u)" = 0 ]; then AS="su postgres -c"; else AS="bash -c"; fi
run() { $AS "$*"; }
rm -rf "$S"; mkdir -p "$S"; [ "$(id -u)" = 0 ] && chown postgres "$S"
run "$BIN/initdb -D $S/data -A trust >/dev/null && $BIN/pg_ctl -D $S/data -o \"-k $S -p $PORT -c listen_addresses=''\" -l $S/log -w start >/dev/null" || { echo "cannot start Postgres"; exit 2; }
trap 'run "$BIN/pg_ctl -D $S/data -m immediate stop >/dev/null" ' EXIT
PSQL="psql -h $S -p $PORT -U postgres -X -q"
fail=0
newdb() { # name [with_migrations_only]
  $PSQL -c "create database $1" postgres >/dev/null
  # roles are cluster-wide: create them once, in the first database
  if [ "$1" = wp_smoke ]; then $PSQL -v ON_ERROR_STOP=1 -f docs/scripts/supabase-auth-stub.sql $1 >/dev/null
  else sed '/^create role/s/^create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;//' docs/scripts/supabase-auth-stub.sql | $PSQL -v ON_ERROR_STOP=1 -f - $1 >/dev/null; fi
  for f in supabase/migrations/*.sql; do $PSQL -v ON_ERROR_STOP=1 -f "$f" $1 >/dev/null || { echo "MIGRATION FAILED: $f in $1"; fail=1; }; done
}
check() { # label expected actual
  if [ "$2" = "$3" ]; then echo "PASS  $1 ($3)"; else echo "FAIL  $1: expected $2, got $3"; fail=1; fi
}
# smoke
newdb wp_smoke
out=$($PSQL -f docs/scripts/rls-smoke.sql wp_smoke 2>&1); check "smoke: expected psql errors" 18 "$(grep -c 'ERROR:' <<<"$out")"
# admin / D23 / D24 suite
newdb wp_admin
out=$($PSQL -v ON_ERROR_STOP=1 -f tests/rls/admin-d23-d24.sql wp_admin 2>&1); echo "$out" | grep -E 'NOTICE|PASSED|ERROR|DETAIL|CONTEXT' | sed 's/^psql:[^ ]* //'
check "admin suite: errors" 0 "$(grep -c 'ERROR:' <<<"$out")"; grep -q 'ALL ADMIN D23/D24 TESTS PASSED' <<<"$out" || { echo "FAIL  admin suite did not reach the end"; fail=1; }
# seed (needs an admin, matches)
newdb wp_noadmin
out=$(sed 's/^rollback;/commit;/' supabase/manual/seed-demo-venues.sql | $PSQL -v ON_ERROR_STOP=1 -f - wp_noadmin 2>&1)
check "seed without admin: errors" 1 "$(grep -c 'ERROR:' <<<"$out")"; grep -q 'No admin profile found' <<<"$out" && echo "PASS  seed refuses with a clear message" || { echo "FAIL  no clear message"; fail=1; }
check "seed without admin: venues written" 0 "$($PSQL -At -c 'select count(*) from public.venues' wp_noadmin)"
newdb wp_seed
$PSQL -c "insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000ad','admin@example.com'),('00000000-0000-0000-0000-0000000000a2','later@example.com'); update public.profiles set role='admin'; update public.profiles set created_at = now() - interval '1 day' where id = '00000000-0000-0000-0000-0000000000ad';
  insert into public.matches(id,league_id,league_name,home_team,away_team,kickoff_utc,postponed) values
   ('tsdb:p','1','L','Past','Team', now() - interval '1 day', false), ('tsdb:pp','1','L','Postponed','Team', now() + interval '1 day', true),
   ('tsdb:1','1','L','A','B', now() + interval '1 day', false), ('tsdb:2','1','L','C','D', now() + interval '2 day', false),
   ('tsdb:3','1','L','E','F', now() + interval '3 day', false), ('tsdb:4','1','L','G','H', now() + interval '4 day', false), ('tsdb:5','1','L','I','J', now() + interval '5 day', false);" wp_seed
# default (rollback) saves nothing
out=$($PSQL -v ON_ERROR_STOP=1 -f supabase/manual/seed-demo-venues.sql wp_seed 2>&1); check "seed default run (rollback): errors" 0 "$(grep -c 'ERROR:' <<<"$out")"
check "seed default run saves nothing" 0 "$($PSQL -At -c 'select count(*) from public.venues' wp_seed)"
for i in 1 2; do
  out=$(sed 's/^rollback;/commit;/' supabase/manual/seed-demo-venues.sql | $PSQL -v ON_ERROR_STOP=1 -f - wp_seed 2>&1); check "seed commit run $i: errors" 0 "$(grep -c 'ERROR:' <<<"$out")"
  out=$($PSQL -v ON_ERROR_STOP=1 -f tests/rls/seed-demo.sql wp_seed 2>&1); echo "$out" | grep -E 'NOTICE|ERROR|DETAIL|CONTEXT' | sed 's/^psql:[^ ]* //'
  check "seed assertions after run $i: errors" 0 "$(grep -c 'ERROR:' <<<"$out")"
done
check "seed owner is the first admin" "00000000-0000-0000-0000-0000000000ad" "$($PSQL -At -c 'select distinct owner_id from public.venues' wp_seed)"
# promote-admin (D23: needs a Google identity)
newdb wp_promote
$PSQL -c "insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000f1','you@example.com'); insert into auth.identities(user_id,provider) values ('00000000-0000-0000-0000-0000000000f1','email');" wp_promote
out=$($PSQL -v ON_ERROR_STOP=1 -f supabase/manual/promote-admin.sql wp_promote 2>&1)
check "promote-admin, password identity only: errors" 1 "$(grep -c 'ERROR:' <<<"$out")"; grep -q 'no Google identity' <<<"$out" && echo "PASS  refused with the Google message" || { echo "FAIL  no Google message"; fail=1; }
$PSQL -c "insert into auth.identities(user_id,provider) values ('00000000-0000-0000-0000-0000000000f1','google');" wp_promote
out=$($PSQL -v ON_ERROR_STOP=1 -f supabase/manual/promote-admin.sql wp_promote 2>&1)
check "promote-admin, with Google identity (unconfirmed email identity too -> still refused by the old guard)" 1 "$(grep -c 'ERROR:' <<<"$out")"; grep -q 'email (password) identity' <<<"$out" && echo "PASS  old email-identity guard still works" || { echo "FAIL  old guard"; fail=1; }
$PSQL -c "delete from auth.identities where provider='email';" wp_promote
out=$($PSQL -v ON_ERROR_STOP=1 -f supabase/manual/promote-admin.sql wp_promote 2>&1)
check "promote-admin, Google identity only: errors" 0 "$(grep -c 'ERROR:' <<<"$out")"
[ $fail = 0 ] && echo "ALL SUITES GREEN" || { echo "SOME SUITES FAILED"; exit 1; }
