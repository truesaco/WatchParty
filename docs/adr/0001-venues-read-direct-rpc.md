# 0001 — Fans read venues with a direct database call, not a Netlify Function

- Status: accepted by the project lead, 2026-12-12 (recorded as **D15** in [decisions.md](../decisions.md))
- Related: D1 (no other servers), D3 (Free-plan credits), D13 (public reads without a function per request), D18 (city filter), D25 (venue coordinates, no PostGIS)

## Context and Problem Statement

When a fan opens a match, the app lists the approved venues showing it, Featured first. Older docs offered two ways to get that list: call the `venues_for_match` database function from the browser, or go through a `/api/venues-for-match` Netlify Function with a short CDN cache. Which one should v1 use?

## Considered Options

* Browser calls `supabase.rpc('venues_for_match', { p_match, p_city })` directly
* A `venues-for-match` Netlify Function that calls the database and is cached by the CDN

## Decision Outcome

Chosen option: "Browser calls the database function directly", because:
- the answer changes with each match and city filter (and with specials, which owners edit), so a CDN cache would be hit rarely and would serve stale specials;
- every uncached function call costs function compute on the Free plan, and D13 shows that function-per-request reads would use up the 300 credits;
- the database function is `security invoker`, so RLS on `venues` and `venue_matches` still protects the data. No secret is needed, so a function adds nothing (D1: functions only where a secret or a third party is involved).

### Consequences

* Good, because there is one less function to build, test, secure and pay for.
* Good, because the content security policy stays the same (`connect-src` already allows `https://*.supabase.co`).
* Good, because the service worker rule stays simple: all Supabase calls are network-only, so no per-user or per-filter data lands in a shared cache. Offline, the match screen shows the cached match and a "you're offline" message instead of venues.
* Bad, because the browser depends on Supabase's API being up. There is no CDN copy to fall back to.
* Bad, because Supabase request counts grow with fan traffic. Watch the Supabase Free-plan usage (Production costs in decisions.md).
* Revisit if venues become the same for most fans (for example, a single "tonight's big match" page). A cached function could then pay off.

---

**Erratum (2026-12-13, architect, wave 2 review).** The second "Good" consequence is out of date: `connect-src` no longer allows the wildcard `https://*.supabase.co`. Since ADR 0002 and doc 05 §5 it lists **one exact host**, the project origin taken from `VITE_SUPABASE_URL` and written into `dist/_headers` by `scripts/write-csp.mjs`. The decision is unchanged: the venues RPC goes to that same host, so it still needs no CSP change.
