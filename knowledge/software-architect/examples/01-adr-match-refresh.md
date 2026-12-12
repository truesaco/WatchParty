# Refresh match data with a scheduled function that hands off to a background function

## Context and Problem Statement

Matches for the competitions in scope must be refreshed every 6 hours from TheSportsDB (D3; free key, ≥ 2.1 s between calls, D7). A full refresh takes about 31 calls, roughly 65 s (doc 02 §2). Netlify scheduled functions stop at 30 s. Where should the paced fetch run, without adding a server (D1)?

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
* Rejected: GitHub Actions cron (violates D7, "no calls from automated runs", and v1 has no GitHub Actions at all, D17) and browser fetch (leaks pacing to every client and breaks the rate limit).
