---
name: venue-marketplace-product
description: WatchParty's two-sided venue marketplace. Fan and bar-owner value, owner onboarding and venue approval, match listings (sound, specials), the Featured business model (manual admin toggle in v1, featured_until), demo venues, broadcast-rights terms, and the metrics that prove value to bars. Use for product decisions, user stories, copy and prioritization.
---

# Venue marketplace product (details: `docs/01-use-case.md`)

## Two sides
- **Fans** want: "Which bar in my city shows *my* match, with sound?" Success: tapping **Directions**.
- **Bar owners** want: full seats on match days. They list matches for free. They **pay for Featured**, which pins them to the top of a match's venue list with a badge.
- **Admin** (the operator): approves venues, turns Featured on or off by hand after an offline payment (`admin_set_featured`, optional `featured_until`), adds missing matches by hand (D8).

## v1 scope
In: the match list (EPL, UCL, La Liga, MLS, Liga 1 Peru, national teams), venues filtered by city or sorted by distance after a Near me tap (D25) with sound, specials and directions, owner sign-up, venue creation (pending → approved), listings, the admin Featured toggle, the Agent Console.
Out: payments, reservations, reviews, live scores, push notifications, native store apps.

## Onboarding rules
- A new venue starts `pending` and is invisible to fans until approved. Approve within 24 h. The admin checks that the business exists.
- The owner accepts terms when listing a match: "We have the right to show this broadcast publicly." The app does not verify broadcast rights.
- Listing a match takes ≤ 30 seconds: pick a match → sound (defaults to the venue's setting) → optional special (≤ 280 characters) → save.
- **Demo venues (D9):** made-up names ending in " (Demo)", `is_demo = true`, a Demo badge, hidden before public launch. Never use real bar names.

## Featured model
- Ranking: featured venues (with `featured_until` in the future or null) first, then by name. After a Near me tap the list sorts by distance and Featured keeps its badge (D25).
- Featured must be clearly labeled ("Featured"). That is honest advertising and an accessibility requirement.
- v1 pricing is offline and manual. Record each paid period (later a `featured_payments` table). Payments through Stripe are a future improvement.

## Metrics (privacy-respecting, no third-party trackers in v1)
- Match views → **Directions taps** (the north-star conversion).
- Venues with ≥ 1 listing in the next 7 days.
- Listings per weekend in peak competitions.
- **Featured share of directions taps** vs non-featured: the number that sells Featured to bars.
Log events to a Supabase table through an insert-only RPC. No personal data beyond what is needed.

## Prioritization lens
For every feature, ask: does it get more bars listing accurate matches, or more fans tapping Directions? If neither, it waits.
