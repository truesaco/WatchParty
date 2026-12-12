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
A **service worker is not required to install** (MDN; see `knowledge/pwa-engineer/docs/01-installability.md`). WatchParty registers one anyway because offline use needs it (§4). Give it a `fetch` handler (Workbox does), which is also the safe choice for older Chrome versions that did require one.

## 2. Manifest for WatchParty

`/manifest.webmanifest` (served with `Content-Type: application/manifest+json`):

```json
{
  "id": "/",
  "name": "WatchParty – Soccer bars in South Florida",
  "short_name": "WatchParty",
  "description": "Find bars and restaurants in South Florida showing the match, with sound on or off and specials.",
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

**To verify on a real iPhone:** iOS 26 behaviour (our knowledge folder documents nothing specific about it) and whether the legacy `apple-mobile-web-app-capable` meta tag is still needed alongside `display: standalone` in the manifest. Record the result here.

With `viewport-fit=cover`, pad the header and bottom bar with `env(safe-area-inset-top/bottom)` so content clears the iPhone notch and home indicator.

## 3. Android vs iPhone: how users install

| | Android (Chrome, Samsung Internet, Edge) | iPhone and iPad (Safari, and other iOS browsers via Share) |
|---|---|---|
| Install trigger | Browser offers "Install app". The page can show its **own button** by catching `beforeinstallprompt` and calling `prompt()` later. | **No `beforeinstallprompt`.** The user taps **Share → Add to Home Screen**. The app can only *explain* this with a small one-time hint. |
| Detect installed | `matchMedia('(display-mode: standalone)')`, the `appinstalled` event | `matchMedia('(display-mode: standalone)')` or `navigator.standalone` |
| Icon source | Manifest `icons` | `apple-touch-icon` (180×180). Manifest icons are a fallback. |
| Push notifications | Web Push (VAPID) | Web Push only works **after the app is added to the Home Screen** (iOS 16.4+), and only after a user gesture asks for permission |
| Storage | Durable. Can request `navigator.storage.persist()`. | Safari can evict script-written storage for sites not used for a while. Installed Home Screen apps get better persistence. **Treat caches as disposable.** Supabase is the source of truth. |
| Geolocation | Works (HTTPS + permission prompt) | Works. **Not used in v1** (city filter, D18). When "Bars near me" comes later, ask only after a tap, never on load. |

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
| Team badges from `r2.thesportsdb.com` | **Cache-first**, expire after 30 days, max 200 entries, `cacheableResponse: {statuses:[0,200]}` | Badges almost never change |
| All Supabase calls (including the fan's `rpc('venues_for_match')`, D15), owner and admin calls, `/api/agent/*` | **Network-only. Never cache.** | Private and per-user data must not land in a shared cache, and specials must be fresh. Offline, the match screen says "You're offline, venues need a connection". |
| Navigation when offline and not cached | Offline fallback page | |

Update flow: register with `registerType: 'prompt'`. When a new service worker is waiting, show "New version available – Reload". This matters because Agent Console approvals redeploy the site often (doc 06).

Netlify headers (`netlify.toml`). These sit in the same file as the security headers in doc 05 §5:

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

**Not for v1.** Everything in scope works as a PWA: listing, maps links, sign-in, installing and offline access (and geolocation, when "Bars near me" is added later).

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

## 6. Installability checklist (run in the development session before pushing)

(There is no GitHub Actions CI in v1, D17: the development session runs these checks before pushing.)

- [ ] Manifest is valid. Chrome DevTools → Application → Manifest shows no errors.
- [ ] 192 px, 512 px and maskable icons exist. `apple-touch-icon` is 180 px.
- [ ] The service worker is registered and controls the page after reload. The site works offline for `/` and the match list.
- [ ] HTTPS only. `sw.js` is served with `no-cache`.
- [ ] Installed on a real **iPhone** (Safari → Share → Add to Home Screen) and a real **Android** phone: opens standalone, status bar and safe areas look right, sign-in persists after relaunch.
- [ ] Lighthouse: performance and accessibility ≥ 90 on a mobile profile. Check installability in DevTools (Application → Manifest) and with the Playwright test in doc 07. (To verify: whether the Lighthouse version you run still has a separate "PWA" category. Nothing in our knowledge folder confirms it was removed.)
