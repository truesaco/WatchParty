# 01 — Use case

## The problem

South Florida (Miami-Dade, Broward, Palm Beach) has a large, mixed soccer audience: Premier League and Champions League fans, a big Latin American community following La Liga, Liga 1 Peru and their national teams, and local MLS fans (Inter Miami). A fan who wants to watch a specific match in public has no reliable way to know:

- which bars nearby are actually showing **that** match (most bars show the "big" game only);
- whether the bar will play the **commentary sound** or just show the picture over music;
- whether there are **specials** (drink deals, food, reservations, cover charge).

Today fans phone around or scroll Instagram stories. Bars, meanwhile, have no simple channel to reach fans of a specific team or league.

## Users and roles

| Role | Who | Needs |
|---|---|---|
| **Fan** (anonymous or signed in) | Anyone with a phone | Browse upcoming matches. Pick one. See the venues showing it in their city (filtered by city, or sorted by distance after a "Near me" tap, D25), with Featured venues first. See sound on or off and specials. Tap for directions. Signing in is optional in v1 (it could unlock favorites later). |
| **Bar owner** (`owner`) | Manager or owner of a bar or restaurant | Create an account. Create and edit **their own** venue (name, address, city, photo, phone, default sound policy). Pick upcoming matches from the feed and mark each one: sound on or off, special, notes. Cannot change Featured status. |
| **Super admin** (`admin`) | The WatchParty operator | Approve or hide venues. Turn **Featured** on or off (and set an end date) after offline payment. Fix any data. Use the Agent Console (doc 06). |

## Core user stories (v1)

Fan:

1. As a fan, I see a list of upcoming matches for the next ~7–10 days, grouped by day in **Eastern time** and filterable by competition (EPL, UCL, La Liga, MLS, Liga 1, national teams).
2. As a fan, I open a match and see the venues showing it. I can pick my city (Miami, Fort Lauderdale, Doral …, default "All cities"). **Featured** venues are pinned on top and clearly labelled, then the rest by name. The app asks for my location only if I tap "Near me", and never stores it (D25).
3. As a fan, each venue card shows: name, city, a **Sound on** or **Sound off** label (text, not only an icon), the special, and buttons for **Directions** (opens Apple Maps or Google Maps) and **Call**.
4. As a fan, I can install the app to my home screen and it opens fast, even on a weak connection (cached match list).

Bar owner:

5. As an owner, I sign up with email and a password, or with Google (D22), and create my venue. No invite and no email confirmation in v1. A new venue starts as `pending` until an admin approves it.
6. As an owner, I search the upcoming-match list and tap **We're showing this**. Then I set sound on or off (default from my venue), the special and notes.
7. As an owner, I can edit or remove my listings. I cannot see or edit other venues' private data.

Admin:

8. As an admin, I see pending venues and approve or hide them.
9. As an admin, I toggle **Featured** with an optional `featured_until` date. Featured venues rank first and get a badge.
10. As an admin, I can add a **manual match** (for a game missing from the feed, for example a friendly the free API does not list).

## Scope

In v1:

- PWA (installable, offline match list), English UI with Spanish planned (see doc 07, i18n).
- Match feed from TheSportsDB free key, refreshed on a schedule.
- Supabase Auth, venue CRUD, match listings, admin Featured toggle.
- Agent Console for the operator (doc 06).

Not in v1 (explicitly):

- **Payments.** Featured is switched on by hand. Stripe Checkout or Payment Links can be added later without changing the data model (`featured_until` already exists).
- Native app store listings (see doc 04 for when that changes).
- Live scores, push notifications, reviews and ratings, reservations.
- PostGIS and radius search (D25 sorts by distance in the browser; the city filter stays).
- Verifying that a bar has the commercial TV rights to show a match. Owners confirm this in the terms when they list a match. Add a terms checkbox.

## Success metrics to instrument

- Matches viewed → venue directions tapped (the main conversion).
- Venues with at least one listing in the next 7 days.
- Listings per weekend in peak competitions (EPL, UCL, national teams).
- Featured venues: share of directions taps they get (this is what justifies the price to bars).

## Competitions in scope and their TheSportsDB IDs (verified)

| Competition | `idLeague` | Season string format |
|---|---|---|
| English Premier League | 4328 | `2026-2027` |
| UEFA Champions League | 4480 | `2026-2027` |
| Spanish La Liga | 4335 | `2026-2027` |
| American Major League Soccer | 4346 | `2026-2027` (as listed by the API) |
| Peruvian Primera División (Liga 1) | 4688 | `2026` (calendar year) |
| International Friendlies | 4562 | `2026` |
| FIFA World Cup | 4429 | `2026` |
| Copa América | 4499 | `2024` is the current season |
| World Cup Qualifying CONMEBOL | 5515 | — |

National teams are also reachable by team: for example Peru is `idTeam 136162` (see doc 02).
