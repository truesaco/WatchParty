#!/usr/bin/env bash
# Re-verify the TheSportsDB free-key findings in docs/02-thesportsdb.md.
# Usage: bash docs/scripts/check-thesportsdb.sh [YYYY-MM-DD]
# Needs curl + python3. Makes ~16 calls spaced 2.2 s apart (well under ~30/min).
set -euo pipefail
KEY="${TSDB_KEY:-123}"
B="https://www.thesportsdb.com/api/v1/json/$KEY"
DAY="${1:-$(date -u +%F)}"

count() {  # prints: <count of first list in the JSON> | first event summary
  python3 -c '
import json, sys
try: d = json.load(sys.stdin)
except Exception: print("NON-JSON"); sys.exit()
for k, v in d.items():
    if isinstance(v, list):
        e = v[0]
        name = e.get("strEvent") or e.get("strLeague") or e.get("strTeam")
        print("%3d %s | %s %s round=%s" % (len(v), k, name, e.get("strTimestamp", ""), e.get("intRound", "")))
    else:
        print(f"  0 {k} (null)")
    break'
}

call() { printf '%-55s ' "$1"; curl -sf "$B/$1" | count || echo "HTTP error"; sleep 2.2; }

call "all_leagues.php"
call "lookupleague.php?id=4688"
for L in 4328 4335 4480 4346 4688 4562; do call "eventsnextleague.php?id=$L"; done
call "eventsday.php?d=$DAY&l=4328"
call "eventsseason.php?id=4328&s=2026-2027"
# Full round: take the round from eventsnextleague
R=$(curl -sf "$B/eventsnextleague.php?id=4328" | python3 -c 'import json,sys;e=json.load(sys.stdin)["events"];print(e[0]["intRound"] if e else 1)'); sleep 2.2
S=$(curl -sf "$B/lookupleague.php?id=4328" | python3 -c 'import json,sys;print(json.load(sys.stdin)["leagues"][0]["strCurrentSeason"])'); sleep 2.2
call "eventsround.php?id=4328&r=$R&s=$S"
call "eventsnext.php?id=136162"     # Peru
call "eventsnext.php?id=137699"     # Inter Miami
call "searchteams.php?t=Peru"
