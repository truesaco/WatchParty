---
name: pwa-frontend
description: WatchParty's installable PWA front end. Web app manifest, icons, Workbox service worker caching strategies, offline mode, update prompt, iPhone vs Android install behaviour, the city filter and "Near me" (geolocation only after a tap, D25), the Vite app structure, supabase-js usage and safe rendering. Use for any front-end, PWA, offline or mobile-browser work.
---

# PWA front end (details: `docs/04-pwa-installability.md`)

## Installability
- HTTPS + `manifest.webmanifest` (`name`, `short_name`, `start_url: "/"`, `scope: "/"`, `display: "standalone"`, theme and background color, icons **192, 512 and maskable 512**; screenshots for the richer Android dialog are a pre-launch to-do) + a registered service worker.
- iOS: `<link rel="apple-touch-icon" href="/icons/apple-touch-icon-180.png">`, `viewport-fit=cover`, pad with `env(safe-area-inset-*)`.
- Android: catch `beforeinstallprompt`, `preventDefault()`, show our own button later.
- **iOS has no install prompt**: show a one-time "Share → Add to Home Screen" hint. Never prompt on the first visit. Hide when `matchMedia('(display-mode: standalone)')` is true.
- iOS Web Push works only for Home Screen apps (16.4+). Safari may evict storage, so caches are disposable and Supabase is the truth.

## Service worker (Workbox / vite-plugin-pwa, `registerType: 'prompt'`)
| Request | Strategy |
|---|---|
| App shell | precache, hashed file names |
| `/api/matches*` | stale-while-revalidate, about 1 day |
| `r2.thesportsdb.com` badges | cache-first, 30 days, max 200 entries |
| Supabase auth (`https://<ref>.supabase.co/auth/v1/*`), owner and admin data, `/api/agent/*` | **network-only, never cached** |
| `/auth/*` navigations (login, signup, forgot, reset, callback; D22) | **network-only**, never the precached shell (`navigateFallbackDenylist: [/^\/auth\//]`, to verify). Offline: "You're offline. Signing in needs a connection." |

Show "New version available – Reload" when a new service worker is waiting (deploys happen on Approve). `sw.js` is served `no-cache`.

## Front-end structure (`docs/05-architecture.md` §2)
Vite + a light framework. `src/lib/time.ts` (Eastern time from `thesportsdb-match-data`), `src/lib/supabase.ts` (publishable key only), routes: matches, match/:id, owner/*, admin/*, admin/agents. Keep strings in message files (en, es-US).

## Rules
- Geolocation only after a "Near me" tap, kept in component state, never stored or sent (D25). The fan picks a city (from `rpc('venue_cities')`, default "All cities"). Venues come from `rpc('venues_for_match', { p_match, p_city })` directly (D15), network-only.
- Directions: Google `https://www.google.com/maps/dir/?api=1&destination=<encoded "address, city, FL">`, Apple `https://maps.apple.com/?daddr=<encoded address>`. Always show the address as text too.
- Show a Featured badge on featured venues and a **Demo** badge when `is_demo` (D9).
- Model and user text is rendered as text or with DOMPurify-sanitized Markdown. Never `innerHTML` raw content.
- Wrap browser-only APIs (share, maps, and geolocation) in small adapters, so Capacitor stays possible later.
- Native wrapper only for store listing, background geofencing, or push without installing. Not in v1.
