# Service worker lifecycle and caching strategies

Sources:
- https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers (MDN source: .../web/api/service_worker_api/using_service_workers/index.md)
- https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching (MDN source: .../web/progressive_web_apps/guides/caching/index.md)
Retrieved: 2026-12-12

## Lifecycle (MDN)

- Requires a secure context (HTTPS or localhost).
- Register: `navigator.serviceWorker.register("/sw.js", { scope: "/" })`. "The default scope for a service worker is the directory where the worker is located"; broaden only with the `Service-Worker-Allowed` header. Serve `/sw.js` from the root.
- First worker: gets `activate` immediately, but "Existing documents will have to be reloaded to actually be controlled" (or call `clients.claim()`).
- Updates: the new version waits until pages controlled by the old one close; it "can call `skipWaiting()` to ask to be activated without waiting". WatchParty shows an "Update available — Reload" prompt and calls `skipWaiting()` only when the user accepts.
- `install` → precache with `event.waitUntil(...)`; `activate` → delete old caches; `fetch` → `event.respondWith(...)`.

## Strategies (MDN Caching guide)

| Strategy | MDN guidance | WatchParty use |
|---|---|---|
| Cache first (precache) | "resources that the PWA is certain to need, that will not change for this version of the app" | app shell: `/`, JS/CSS bundles, icons |
| Cache first with refresh (stale-while-revalidate) | "when responsiveness is important, and freshness is somewhat important but not essential" | `GET /api/matches*` (about 1 day). Team badges use cache-first with a 30-day expiry (docs/04 §4). |
| Network first | "important to get the most fresh response possible, but for which a cached resource is better than nothing" | Not used in WatchParty. `/api/matches` is stale-while-revalidate and venues are network-only (docs/04 §4, D15). |
| Network only | "no response is better than a possibly-outdated response" | all Supabase calls, including `rpc('venues_for_match')` (D15), auth, owner edits, `/api/agent/*`, admin RPCs |

- Cache-first entries are "never refreshed until a new version of the service worker is installed" — version the cache name and delete old caches on `activate`.
- Network only fits the auth routes (D22): `/auth/*` navigations carry one-time query parameters (reset `token_hash`, OAuth `code`), so they must never be answered from the precached shell or a cache. Note: this is our application of MDN's "no response is better than a possibly-outdated response". Workbox's `navigateFallbackDenylist` as the way to exclude them is **not sourced in this folder (to verify** against the Workbox docs and the installed vite-plugin-pwa version). See docs/04 §4.1.
- Only cache `response.ok` responses; never cache responses that carry user-specific data for another user.
