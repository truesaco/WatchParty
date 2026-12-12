# 02 — TheSportsDB: what the free key really returns

All results below come from live calls made on **2026-12-12** with the free key `123` against `https://www.thesportsdb.com/api/v1/json/123/…`, spaced at least 2 seconds apart. Re-run them with [scripts/check-thesportsdb.sh](scripts/check-thesportsdb.sh).

Official docs: https://www.thesportsdb.com/documentation. The free key is meant for testing and development and is limited to about **30 requests per minute**, with capped result counts. The v2 API and higher limits need a paid (premium) key. **Decision D7:** v1 uses the free key. A paid key is a **production cost** to budget before public launch (see [decisions.md](decisions.md)).

## 1. Endpoint results on the free key (verified)

| Endpoint | Purpose | Free-key result |
|---|---|---|
| `all_leagues.php` | List all leagues | **10 rows only** (EPL, Championship, SPL, Bundesliga, Serie A, Ligue 1, La Liga, Greek, Eredivisie, Belgian). Not usable for discovery. |
| `search_all_leagues.php?c=England&s=Soccer` | Leagues by country | **5 rows only**, alphabetical (EFL Cup, EFL Trophy, Isthmian…). The Premier League was **not** in them. Not usable. |
| `lookupleague.php?id=4328` | One league by ID | ✅ Works. Gives `strCurrentSeason`. |
| `eventsnextleague.php?id=…` | Next events in a league | ⚠️ **1 event only** |
| `eventspastleague.php?id=…` | Past events in a league | ⚠️ **1 event only** |
| `eventsnext.php?id={idTeam}` | A team's next events | ⚠️ **1 event, or `null`** (Peru returned `null` when it had no scheduled game) |
| `eventslast.php?id={idTeam}` | A team's past events | ⚠️ 1 event (key is `results`, not `events`) |
| `eventsday.php?d=YYYY-MM-DD&l={idLeague}` | Events on a day in one league | ⚠️ **3 events max**. EPL had 5 games on 2026-12-13 and the API returned 3. |
| `eventsday.php?d=YYYY-MM-DD&s=Soccer` | All soccer on a day | ⚠️ 3 events max (it returned Norwegian games). Useless. |
| `eventsseason.php?id=…&s=2026-2027` | Whole season | ⚠️ **15 events**: the *first* 15 of the season, which have already been played. Useless for upcoming games. |
| `eventsround.php?id=…&r={round}&s={season}` | All events in a round | ✅ **Full round**: EPL round 15 returned 10/10 and UCL round 7 returned 18. **This is the main source.** |
| `lookupevent.php?id={idEvent}` | One event | ✅ Full detail (teams, badges, venue, timestamp, status, round) |
| `searchevents.php?e=Arsenal_vs_Bournemouth&s=2026-2027` | Event by name | ✅ Works |
| `searchteams.php?t=Peru` | Team by name | ✅ 1 match (enough when the name is exact) |
| `search_all_teams.php?l=English%20Premier%20League` | Teams in a league | ⚠️ 10 rows |
| `lookuptable.php?l=4328&s=2026-2027` | Standings | ⚠️ 5 rows |
| `lookuptv.php?id={idEvent}` / `eventstv.php` | TV listings | ⚠️ 1–2 rows (Iceland and New Zealand channels in our sample). No US data. **Do not rely on it.** |
| `lookup_all_players.php` | Squad | ⚠️ 10 rows (not needed) |
| `/api/v2/...` | v2 API | ❌ HTTP 400 without a premium key |

Response headers: `cache-control: public, max-age=14400` (TheSportsDB's own Cloudflare cache, 4 hours) and `access-control-allow-origin: *`. CORS is open, but **do not call it from the browser**: that would spend the shared 30/min budget per user and could not be cached centrally.

### IDs confirmed

Leagues: EPL `4328`, La Liga `4335`, UCL `4480`, UEL `4481`, MLS `4346`, Peru Primera División `4688`, International Friendlies `4562`, FIFA World Cup `4429`, Copa América `4499`, WC Qualifying CONMEBOL `5515`.

Teams: Arsenal `133604`, Inter Miami `137699`, Peru `136162`. Find others with `searchteams.php?t=` once and hard-code them in config (one call each, never per user request).

## 2. Recommended fetch strategy (stays under the limit)

The free key returns full **rounds** but only one "next" event. So:

```
for each league in [4328, 4335, 4480, 4346, 4688, 4562]:   # 4562 = International Friendlies
    next = eventsnextleague(league)                 # 1 call → gives intRound N and strSeason
    if next is null: continue                        # off-season
    season = next.strSeason                          # never hard-code the season string
    if N > 0:
        round N   = eventsround(league, N, season)   # 1 call → all games in the current round
        round N+1 = eventsround(league, N+1, season) # 1 call → next round (next weekend)
    else:                                            # intRound = 0: MLS playoffs, Liga 1 finals, friendlies
        eventsday(date, l=league) for the next 7 Eastern dates   # 3 events max each
national teams:
    for team in tracked_national_teams (Peru, USA, Mexico, Colombia, Argentina, Brazil, Venezuela, …):
        eventsnext(team)                             # 1 event each, may be null
```

That is about 6 + 4×2 + 2×7 (two round-0 leagues, e.g. MLS playoffs and friendlies) + ~8 ≈ **36 calls per full refresh** at most. Space them at least **2.1 s** apart, which takes about 76 s. That is too long for a scheduled function (30 s limit), so:

- a **scheduled function** (`refresh-matches`, every **6 hours** to save Netlify Free credits, D3) only triggers
- a **background function** (`refresh-matches-background`, 15 min limit). It makes the calls slowly, normalizes them and **upserts** them into the Supabase `matches` table.

Notes and edge cases:

- **Season string: read it, don't build it.** Always pass the `strSeason` that `eventsnextleague` returned for the same league. Formats differ by league and can change: on 2026-12-12 MLS returned `2026-2027`, not the calendar year, while Friendlies and Liga 1 use `2026`. A hard-coded season makes `eventsround` return `null` silently.
- **Peru and other national teams come mainly through Friendlies (4562).** On 2026-12-12 `eventsnext.php?id=136162` (Peru) returned `null`, and Peru's last match (vs Panama, 2026-12-09) was a friendly. Friendlies is therefore in the league loop with the round-0 fallback, so a scheduled Peru friendly appears through `eventsday&l=4562`. Limit: `eventsday` returns 3 events per day, and international windows have many friendlies on one day, so a Peru match can still be missed. `eventsnext` for tracked teams and the admin's manual match (D8) cover that gap.

- **`intRound = 0` (verified for MLS, Liga 1 and friendlies on 2026-12-12).** Playoffs, finals and friendlies have no round number, so `eventsround` cannot be used. Fallback: call `eventsday.php?d=…&l={league}` for each of the next 7 Eastern dates (returns 3 events max per day, usually enough for playoffs), plus `eventsnext.php` for key teams (for example Inter Miami `137699`). Budget about 7 extra calls per round-less league, and refresh those leagues less often.

- **Cup rounds.** For the UCL league phase, `intRound` is a plain matchday (round 7 = 18 games). Knockout rounds in TheSportsDB use special round numbers **(to verify)** when the stage starts in February. Always take the round number from `eventsnextleague` instead of guessing it.
- **Rounds spread over several days.** EPL round 15 ran from 12 to 14 December. Fetching N and N+1 covers roughly 7–10 days ahead.
- **Postponed games.** Keep `strPostponed` and `strStatus` (`NS` = not started, `FT`, `1H`, `2H`, …). Hide `FT` games from the "upcoming" list.
- **Missing games.** The free key cannot list every friendly or qualifier. That is why the admin can add a **manual match** (decision D8) (doc 03, `matches.source = 'manual'`).
- **Off-season.** Any league can return `{"events": null}` between seasons (verified on 2026-12-12 for WC Qualifying CONMEBOL `5515` and Peru's `eventsnext`). Liga 1 Peru runs on the calendar year. MLS does not simply go quiet in December: on 2026-12-12 `eventsnextleague` returned a round-0 playoff match (New England vs Charlotte) with season `2026-2027`, so MLS goes through the round-0 fallback, not the null case. Handle `{"events": null}` everywhere and keep the old rows.
- **Rate-limit errors.** If the API returns HTTP 429 or non-JSON, back off (for example 60 s) and keep the previous data. Never delete rows because one refresh failed.

## 3. Event fields to keep

From a verified `lookupevent` response, normalize to:

| Our column | TheSportsDB field | Note |
|---|---|---|
| `id` | `idEvent` | text primary key, stable |
| `league_id`, `league_name` | `idLeague`, `strLeague` | |
| `season`, `round` | `strSeason`, `intRound` | |
| `home_team`, `away_team` | `strHomeTeam`, `strAwayTeam` | |
| `home_badge`, `away_badge` | `strHomeTeamBadge`, `strAwayTeamBadge` | image URLs on `r2.thesportsdb.com` |
| `kickoff_utc` | `strTimestamp` | **UTC, without a `Z`.** Parse as UTC. |
| `status` | `strStatus` | `NS`, `FT`, … |
| `venue_name` | `strVenue` | the stadium (not our bar venue) |
| `postponed` | `strPostponed` | `"yes"` or `"no"` |
| `thumb` | `strThumb` | optional hero image |

Ignore `dateEventLocal` and `strTimeLocal`: they are in the **stadium's** time zone and are often empty (`''` or `null`). Also ignore `dateEvent` for grouping, because it is the UTC date.

## 4. Showing matches in Eastern time

Verified examples (December = EST, UTC−5):

| Match | `strTimestamp` (UTC) | Shown in Miami |
|---|---|---|
| Arsenal vs Bournemouth (EPL) | 2026-12-13T14:00:00 | Sun Dec 13, 9:00 AM |
| Real Betis vs Racing (La Liga) | 2026-12-12T20:00:00 | Sat Dec 12, 3:00 PM (`strTimeLocal` said 21:00, which is Spain's time) |
| New England vs Charlotte (MLS) | 2026-12-12T23:30:00 | Sat Dec 12, 6:30 PM |
| Alianza Lima vs Universitario (Liga 1) | 2026-12-13T22:00:00 | Sun Dec 13, 5:00 PM |
| USA vs Jamaica (friendly) | 2026-12-13T20:30:00 | Sun Dec 13, 3:30 PM |

Code (no library needed, works in every modern browser and in Node):

```js
const ET = 'America/New_York';

export function parseTsdbTimestamp(ts) {
  // "2026-12-13T14:00:00" is UTC without a zone. Add "Z" so it is not read as local time.
  return new Date(ts.endsWith('Z') ? ts : ts + 'Z');
}

export const formatKickoff = (d, locale = 'en-US') =>
  new Intl.DateTimeFormat(locale, {
    timeZone: ET, weekday: 'short', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  }).format(d);                                     // "Sun, Dec 13, 9:00 AM EST"

export const etDayKey = (d) =>                       // for grouping into "Today", "Tomorrow"…
  new Intl.DateTimeFormat('en-CA', { timeZone: ET }).format(d); // "2026-12-13"
```

Rules:

- Store `kickoff_utc timestamptz` in Postgres. Never store Eastern time strings.
- Group the list by `etDayKey`, **not** by `dateEvent`. A game at 01:00 UTC on the 14th belongs to the evening of the 13th in Miami.
- When you query "matches in the next N days" in SQL, filter on `kickoff_utc` with UTC instants computed from Eastern midnight, or simply `kickoff_utc >= now() - interval '2 hours'`.
- Daylight saving time (March and November) is handled by `Intl` and by `timestamptz`. Unit-test one date on each side of the switch (doc 07).
- Render with `<time datetime="2026-12-13T14:00:00Z">Sun, Dec 13, 9:00 AM EST</time>` for accessibility and machine readability.
- Spanish UI: the same function with `locale = 'es-US'`.

## 5. Caching inside Netlify so users never hit the limit

Three layers, from most to least important:

1. **Supabase is the system of record.** The background refresh writes normalized rows to `matches`. User requests read from Supabase (or from layer 2), and **never** cause a TheSportsDB call. This is what makes the 30/min limit irrelevant to user traffic.
2. **Netlify CDN cache on the public read function.** `GET /api/matches?league=4328` (a Netlify Function) returns JSON with
   ```
   Netlify-CDN-Cache-Control: public, durable, max-age=300, stale-while-revalidate=3600
   Cache-Control: public, max-age=60
   ```
   `durable` stores the response in Netlify's shared durable cache, so other edge nodes reuse it without invoking the function again. `stale-while-revalidate` serves the old copy while the function refreshes in the background (source: docs.netlify.com/build/caching/caching-overview). After the background refresh finishes, it can purge the cache by tag (`Netlify-Cache-Tag: matches` + `purgeCache({ tags: ['matches'] })` from `@netlify/functions`) **(to verify the exact API in the docs before coding)**.
3. **Netlify Blobs for raw responses (optional).** Store each raw TheSportsDB response under a key such as `tsdb/eventsround/4328/15/2026-2027` with `{ fetchedAt }` metadata. If a fetch fails or is rate-limited, re-normalize from the last good blob. Use `getStore('tsdb')` from `@netlify/blobs` inside the function.

Sketch of the background function:

```js
// netlify/functions/refresh-matches-background.mjs  (the "-background" suffix makes it a background function)
import { getStore } from '@netlify/blobs';
import { createClient } from '@supabase/supabase-js';

const BASE = 'https://www.thesportsdb.com/api/v1/json/' + (process.env.TSDB_KEY ?? '123');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function tsdb(path, store) {
  await sleep(2100);                                    // stay at or below about 28 calls/min
  const res = await fetch(`${BASE}/${path}`);
  if (!res.ok) throw new Error(`TSDB ${res.status} ${path}`);
  const json = await res.json();
  await store.setJSON(path, json, { metadata: { fetchedAt: Date.now() } });
  return json;
}

export default async () => {
  const store = getStore('tsdb');
  const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  // … loop as in section 2, then normalize and upsert:
  // await db.from('matches').upsert(rows, { onConflict: 'id' });
};
```

The service-role key bypasses RLS. It may be used **only** in server functions like this one, never in the browser (doc 05).
