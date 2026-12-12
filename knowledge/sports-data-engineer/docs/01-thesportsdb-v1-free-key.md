# TheSportsDB v1 API: free key, base URL, rate limit, free-key result caps

Source: https://www.thesportsdb.com/documentation
Retrieved: 2026-12-12

## Free vs premium (quoted)

- "The current free API key is: 123"
- "The Premium API includes all methods in V1 with larger limits as well as some extra stuff like livescores and video highlight links."
- "Premium also allows you to use the more modern V2 API." "V2 is only for premium subscribers and will be the only version developed going forward."
- About v1 authentication: "API users are authenticated with a simple numeric API key in the URL. ... the key is visible to anyone who wants to poke around your web requests."

## Base URLs and auth

| | Value |
|---|---|
| v1 base | `https://www.thesportsdb.com/api/v1/json` + `/123/` (free key) + `endpoint.php?...` |
| v1 example | `https://www.thesportsdb.com/api/v1/json/123/searchteams.php?t=Arsenal` |
| v2 base | `https://www.thesportsdb.com/api/v2/json` (premium only) |
| v2 auth | "you must include API key in the header using this attribute 'X-API-KEY'" |

## Rate limit (quoted)

- "Free users 30 requests per minute." Premium 100 per minute, Business 120 per minute.
- "You will recieve a "429" http header if you breach the limit, then you will need to wait another minute until requests will work again."

WatchParty rule (D7): space calls at least **2.1 s** apart (≈ 28/min), and only call from Netlify Functions, never from the browser or CI.

## Endpoints WatchParty uses, with the documented free limit

| Endpoint (v1) | Params | Documented free limit | Premium |
|---|---|---|---|
| `lookupleague.php` | `id` (league) | 1 | 1 |
| `eventsnextleague.php` | `id` (league) | 1 | 20 |
| `eventspastleague.php` | `id` (league) | 1 (verified live) | — |
| `eventsnext.php` | `id` (team) | 1, "*free key only shows home event" | 10 |
| `eventslast.php` | `id` (team) | 1, "*free key only shows home event" | 10 |
| `eventsday.php` | `d=YYYY-MM-DD`, optional `s` (sport) or `l` (league id/name) | 3 | 1500 |
| `eventsseason.php` | `id` (league), `s` (season) | 15 | 3000 |
| `lookupevent.php` | `id` (event) | — | — |
| `lookuptv.php` | `id` (event) | 2 | 100 |
| `lookuptable.php` | `l` (league), optional `s` ("Limited to featured soccer leagues ONLY") | 5 | 100 |
| `all_leagues.php` | none | 10 | 3000 |
| `search_all_leagues.php` | `c` country, `s` sport | 10 | 100 |
| `searchteams.php` | `t` | 1 ("Free tier limited to just \"Arsenal\". Upgrade for full search.") | 10 |

`eventsround.php?id={league}&r={round}&s={season}` is **not listed** on the documentation page we retrieved, but it answers on the free key and returns the full round (verified live; see 02-verified-free-key-behaviour.md). Treat it as undocumented: re-verify with `bash docs/scripts/check-thesportsdb.sh` before relying on it after any API change.
