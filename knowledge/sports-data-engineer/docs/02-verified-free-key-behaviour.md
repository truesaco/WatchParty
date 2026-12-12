# What the free key really returns (WatchParty live verification)

Source: live calls to https://www.thesportsdb.com/api/v1/json/123/ (script: docs/scripts/check-thesportsdb.sh; full table in docs/02-thesportsdb.md)
Retrieved: 2026-12-12

Prefer this file over the documentation page when they disagree: it is what the API actually did.

## League and team IDs we use

| Competition | idLeague | Season format |
|---|---|---|
| English Premier League | 4328 | `2026-2027` |
| Spanish La Liga | 4335 | `2026-2027` |
| UEFA Champions League | 4480 | `2026-2027` |
| UEFA Europa League | 4481 | `2026-2027` |
| American Major League Soccer | 4346 | `2026` |
| Peruvian Primera División (Liga 1) | 4688 | `2026` |
| International Friendlies | 4562 | — |
| FIFA World Cup | 4429 | — |
| Copa América | 4499 | — |
| WC Qualifying CONMEBOL | 5515 | — |

Teams: Arsenal 133604, Inter Miami 137699, Peru 136162.

## Caps observed

- `eventsnextleague` / `eventspastleague`: 1 event.
- `eventsnext` / `eventslast` (team): 1 event or `null`; `eventslast` uses the key **`results`**, not `events`.
- `eventsday`: max 3 events (EPL had 5 games on 2026-12-13, API returned 3).
- `eventsseason`: the **first** 15 events of the season (already played) — useless for upcoming games.
- `eventsround`: **full round** (EPL round 15 → 10/10, UCL round 7 → 18). Main source.
- `lookuptv`: 1–2 non-US rows. Do not rely on it.
- `/api/v2/...`: HTTP 400 without a premium key.

## Rounds

- `intRound` from `eventsnextleague` gives the current round N; fetch rounds N and N+1 with `eventsround`.
- `intRound = "0"` for MLS playoffs, Liga 1 finals and friendlies. Then `eventsround` is not useful; fall back to `eventsday` for each of the next 7 Eastern dates (with `l=`) plus `eventsnext` for tracked teams.

## Response headers and caching

- `cache-control: public, max-age=14400` (4 h at TheSportsDB's CDN) and `access-control-allow-origin: *`.
- Our caching layers: refresh every 6 h (scheduled trigger → background function, D3) → upsert into Supabase `matches` → front end reads Supabase (or a cached `/api/matches` with `Netlify-CDN-Cache-Control: public, durable, max-age=300, stale-while-revalidate=600`).

## Timestamps

- `strTimestamp` (e.g. `2026-12-13T14:00:00`) is **UTC with no `Z`**. Append `Z` before parsing.
- Ignore `strTimeLocal`, `dateEventLocal` and `dateEvent` for display; group days by the Eastern date.
