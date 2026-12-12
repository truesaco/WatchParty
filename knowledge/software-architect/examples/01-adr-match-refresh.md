# Refresh match data with a scheduled function that hands off to a background function

## Context and Problem Statement

Matches for 6 leagues must be refreshed daily from TheSportsDB (free key, ≥ 2.1 s between calls, D7). A full round fetch takes about 16 calls, roughly 35 s. Netlify scheduled functions stop at 30 s. Where should the paced fetch run, without adding a server (D1)?

## Considered Options

* Scheduled function does everything
* Scheduled function triggers a background function that does the paced fetch
* GitHub Actions cron calls TheSportsDB and writes to Supabase
* Fetch from the browser when a fan opens the app

## Decision Outcome

Chosen option: "Scheduled function triggers a background function", because it is the only option that:
- fits the 30 s scheduled limit;
- stays on Netlify (D1);
- keeps TheSportsDB out of CI and the browser (D7).

### Consequences

* Good, because each step is within its documented limit, and the refresh runs only on published deploys.
* Good, because the service-role key stays in functions only.
* Bad, because there are two functions to monitor. The background function must be idempotent (upsert on `idEvent`) and must log failures, because background functions return no result to the caller.
* Rejected: GitHub Actions cron (violates D7, "no CI calls") and browser fetch (leaks pacing to every client and breaks the rate limit).
