---
name: thesportsdb-match-data
description: TheSportsDB free-key integration for WatchParty. Endpoints that work and their result caps, league and team IDs, the round-based fetch strategy with the intRound=0 fallback, 30 req/min pacing, normalization to the matches table, and UTC to Eastern-time display. Use for anything touching match data or kickoff times.
---

# TheSportsDB match data (full detail: `docs/02-thesportsdb.md`)

Base: `https://www.thesportsdb.com/api/v1/json/123/` (free key, D7). About 30 requests/minute. **Never call it from the browser.** Only the background refresh function calls it.

## Verified free-key behaviour (2026-12-12)
| Endpoint | Free result |
|---|---|
| `eventsround.php?id=L&r=R&s=SEASON` | **Full round** (main source) |
| `eventsnextleague.php?id=L` / `eventspastleague.php` | 1 event (use it to find the current `intRound` and `strSeason`) |
| `eventsday.php?d=YYYY-MM-DD&l=L` | max 3 events |
| `eventsnext.php?id=TEAM` | 1 event or `null` |
| `eventsseason.php` | first 15 of the season only (useless) |
| `lookupevent.php?id=E`, `lookupleague.php?id=L`, `searchteams.php?t=NAME` | work |
| `all_leagues.php` / `search_all_leagues.php` | capped (10 / 5): don't use for discovery |
| `lookuptv.php` | 1–2 non-US rows: don't use |
| v2 API | 400 without a paid key |

IDs: EPL 4328 · La Liga 4335 · UCL 4480 · MLS 4346 (season `2026-2027`) · Liga 1 Peru 4688 (season `2026`) · Friendlies 4562 (season `2026`) · World Cup 4429 · Copa América 4499 · WCQ CONMEBOL 5515. Teams: Peru 136162 · Inter Miami 137699 · Arsenal 133604.

## Refresh strategy (every 6 h, D3)
1. Scheduled function `refresh-matches` (30 s limit) only triggers `refresh-matches-background` (15 min).
2. For each league (EPL, La Liga, UCL, MLS, Liga 1 **and Friendlies 4562**, so Peru's friendlies show up): `eventsnextleague` gives round N and the season, then fetch `eventsround` N and N+1. **Pass the `strSeason` it returned; never hard-code a season** (MLS is `2026-2027`).
3. **If `intRound` is 0 or missing** (MLS playoffs, Liga 1 finals, friendlies; verified): fetch `eventsday` for each of the next 7 Eastern dates (3 max each), plus `eventsnext` for the key teams.
4. Wait **≥ 2.1 s between calls**. On a 429 or non-JSON response, back off and **keep the old rows**. Never delete matches because a refresh failed.
5. Save raw JSON to Netlify Blobs (`tsdb` store). Upsert normalized rows into `public.matches` (service role), `onConflict: 'id'`.
6. Handle `{"events": null}` and the `results` key (`eventslast`) everywhere.

## Normalization
`idEvent`→`id` · `idLeague`/`strLeague` · `strSeason` · `intRound` · `strHomeTeam`/`strAwayTeam` · team badges · **`strTimestamp` → `kickoff_utc`** · `strStatus` · `strPostponed = "yes"` → `postponed` · `strVenue` → `stadium`. Ignore `strTimeLocal`, `dateEventLocal` and `dateEvent`. Manual matches (D8) use `source='manual'` and the ID `manual-<uuid>`.

## Eastern time
```js
const parse = (ts) => new Date(ts.endsWith('Z') ? ts : ts + 'Z');   // strTimestamp is UTC without a Z
const fmt = (d, locale = 'en-US') => new Intl.DateTimeFormat(locale, { timeZone: 'America/New_York',
  weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(d);
const etDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(d);
```
Group by `etDay`, not by `dateEvent`. Check: `2026-12-13T14:00:00` → "Sun, Dec 13, 9:00 AM EST". Test both sides of the DST switch. Render inside `<time datetime="…Z">`.

Re-verify the API with `bash docs/scripts/check-thesportsdb.sh`.
