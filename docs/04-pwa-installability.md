# 04 — PWA installability (iPhone and Android) and when to go native

Sources: MDN [Making PWAs installable](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable), [Web app manifest](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest), [Trigger installation from your PWA](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Trigger_install_prompt), [Service Worker API](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API), [Offline and background operation](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation).

## 1. Installability requirements (MDN)

To be installable on Chromium browsers (Chrome, Edge, Samsung Internet on Android), the app must:

1. Be served over **HTTPS** (Netlify does this by default; `localhost` also counts for testing).
2. Link a **web app manifest** with at least:
   - `name` or `short_name`
   - `icons` including a **192 px** and a **512 px** icon
   - `start_url`
   - `display` (or `display_override`) set to `standalone`, `fullscreen` or `minimal-ui`
   - `prefer_related_applications` not set to `true`
3. Register a **service worker**. A `fetch` handler is the safe choice, even though Chrome's rules have relaxed over time.

## 2. Manifest for WatchParty

`/manifest.webmanifest` (served with `Content-Type: application/manifest+json`):

```json
{
  "id": "/",
  "name": "WatchParty – Soccer bars in South Florida",
  "short_name": "WatchParty",
  "description": "Find bars and restaurants near you showing the match, with sound on or off and specials.",
  "lang": "en-US",
  "start_url": "/?source=pwa",
  "scope": "/",
  "display": "standalone",
  "orientation": "portrait",
  "background_color": "#0B1F14",
  "theme_color": "#0B1F14",
  "categories": ["sports", "food", "lifestyle"],
  "icons": [
    { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "/icons/maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ],
  "shortcuts": [
    { "name": "Today's matches", "url": "/?day=today" },
    { "name": "Bar owner dashboard", "url": "/owner" }
  ],
  "screenshots": [
    { "src": "/screens/matches.png", "sizes": "1080x1920", "type": "image/png", "form_factor": "narrow" }
  ]
}
```

`screenshots` and `description` enable Chrome's richer install dialog on Android. A maskable icon keeps its content inside the central safe zone (about 80%).

In `index.html`:

```html
<link rel="manifest" href="/manifest.webmanifest">
<meta name="theme-color" content="#0B1F14">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<!-- iOS Safari uses these rather than the manifest icons -->
<link rel="apple-touch-icon" href="/icons/apple-touch-icon-180.png">
<meta name="apple-mobile-web-app-title" content="WatchParty">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
```

With `viewport-fit=cover`, pad the header and bottom bar with `env(safe-area-inset-top/bottom)` so content clears the iPhone notch and home indicator.

## 3. Android vs iPhone: how users install

| | Android (Chrome, Samsung Internet, Edge) | iPhone and iPad (Safari, and other iOS browsers via Share) |
|---|---|---|
| Install trigger | Browser offers "Install app". The page can show its **own button** by catching `beforeinstallprompt` and calling `prompt()` later. | **No `beforeinstallprompt`.** The user taps **Share → Add to Home Screen**. The app can only *explain* this with a small one-time hint. |
| Detect installed | `matchMedia('(display-mode: standalone)')`, the `appinstalled` event | `matchMedia('(display-mode: standalone)')` or `navigator.standalone` |
| Icon source | Manifest `icons` | `apple-touch-icon` (180×180). Manifest icons are a fallback. |
| Push notifications | Web Push (VAPID) | Web Push only works **after the app is added to the Home Screen** (iOS 16.4+), and only after a user gesture asks for permission |
| Storage | Durable. Can request `navigator.storage.persist()`. | Safari can evict script-written storage for sites not used for a while. Installed Home Screen apps get better persistence. **Treat caches as disposable.** Supabase is the source of truth. |
| Geolocation | Works (HTTPS + permission prompt) | Works. Ask only after a tap ("Find bars near me"), never on load. |

Install UX for WatchParty:

- Never prompt on first visit. After the fan has opened 2 matches, or after an owner signs in, show a small banner: **Install WatchParty**. On Android it calls the deferred `beforeinstallprompt`. On iOS it opens a sheet with the Share icon and "Add to Home Screen".
- Hide the banner when `display-mode: standalone` is true, or for 30 days after it is dismissed.

```js
let deferred;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; showInstallButton(); });
async function onInstallClick() {
  if (deferred) { deferred.prompt(); await deferred.userChoice; deferred = null; }
  else if (isIOS()) { openIOSInstructions(); }
}
```

## 4. Service worker plan

Use **Workbox** (through `vite-plugin-pwa` if the front end uses Vite) rather than writing the caching by hand. Strategies:

| Request | Strategy | Why |
|---|---|---|
| App shell (HTML, JS, CSS, fonts, icons) | **Precache** at build time, with versioned file names | Instant start and offline open |
| `GET /api/matches*` (public match list) | **Stale-while-revalidate**, max age about 1 day | Opens instantly, even offline, then updates |
| `GET /api/venues-for-match*` | **Network-first** with a 4 s timeout, then fall back to cache | Freshness matters (specials change) but offline still shows something |
| Team badges from `r2.thesportsdb.com` | **Cache-first**, expire after 30 days, max 200 entries, `cacheableResponse: {statuses:[0,200]}` | Badges almost never change |
| Supabase auth, owner and admin API calls, `/api/agent/*` | **Network-only. Never cache.** | Private and per-user data must not land in a shared cache |
| Navigation when offline and not cached | Offline fallback page | |

Update flow: register with `registerType: 'prompt'`. When a new service worker is waiting, show "New version available – Reload". This matters because Agent Console approvals redeploy the site often (doc 06).

Netlify headers (`netlify.toml`):

```toml
[[headers]]
  for = "/sw.js"
  [headers.values]
    Cache-Control = "no-cache"          # the browser must always check for a new service worker
[[headers]]
  for = "/manifest.webmanifest"
  [headers.values]
    Content-Type = "application/manifest+json"
[[headers]]
  for = "/assets/*"
  [headers.values]
    Cache-Control = "public, max-age=31536000, immutable"
```

## 5. Do we need a native wrapper (Capacitor)?

**Not for v1.** Everything in scope works as a PWA: listing, maps links, geolocation, sign-in, installing and offline access.

Consider **Capacitor** (wrap the same web code in a native iOS or Android shell) only if one of these becomes a requirement:

| Requirement | PWA | Needs a wrapper |
|---|---|---|
| Listing in the **Apple App Store** (discoverability, "download our app") | ❌ | ✅ Capacitor. Note that Apple's guideline 4.2 rejects apps that are "just a website", so add real native value. |
| Listing in **Google Play** | ❌ | ✅ A Trusted Web Activity (Bubblewrap / PWABuilder) is the lighter option. Capacitor also works. |
| Push notifications for **iPhone users who don't install** to the Home Screen | ❌ | ✅ |
| **Background geofencing** ("alert me when I'm near a bar showing Peru") | ❌ | ✅ |
| Rich native maps, widgets, Live Activities with scores | ❌ | ✅ |
| In-app purchases for consumers | n/a | Store rules apply. Featured is a **B2B** sale to bars and can be paid on the web (Stripe), so this does not force native. |

Recommendation: ship the PWA and measure installs. If store presence is needed later, add Capacitor around the **same** build output (`dist/`), so it is not a rewrite. Keep the code free of hard browser-only assumptions: wrap geolocation, sharing and opening maps behind small adapter functions.

## 6. Installability checklist (put this in CI and the PR template)

- [ ] Manifest is valid. Chrome DevTools → Application → Manifest shows no errors.
- [ ] 192 px, 512 px and maskable icons exist. `apple-touch-icon` is 180 px.
- [ ] The service worker is registered and controls the page after reload. The site works offline for `/` and the match list.
- [ ] HTTPS only. `sw.js` is served with `no-cache`.
- [ ] Installed on a real **iPhone** (Safari → Share → Add to Home Screen) and a real **Android** phone: opens standalone, status bar and safe areas look right, sign-in persists after relaunch.
- [ ] Lighthouse: performance and accessibility ≥ 90 on a mobile profile. Recent Lighthouse versions removed the separate "PWA" category, so check installability in DevTools and with the Playwright test in doc 07.
