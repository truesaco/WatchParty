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
| **`/auth/*` navigations** (`/auth/login`, `/auth/signup`, `/auth/forgot`, `/auth/reset`, `/auth/callback`; D22) | **Network-only. Never served from the precached app shell while online.** Offline: a dedicated "auth offline" state, not a stale page | The reset link (`token_hash`) and the Google OAuth return (PKCE `code`) carry one-time query parameters. A cached shell or cached copy must never stand in for them. |
| `https://<project-ref>.supabase.co/auth/v1/*` | **Network-only. Never cache.** | Already covered by "all Supabase calls" above. Stated explicitly because sessions, tokens, `verifyOtp` and the OAuth code exchange all go through it (D22, doc 08 §1 point 5 and §9 rule 4). |
| Other navigation when offline and not cached | Offline fallback page | |

### 4.1 Auth routes and the service worker (D22)

Doc 08 defines the routes. This is how the service worker treats them.

1. **Online:** a navigation to any `/auth/*` URL goes to the network, with its query string intact. It is never answered from the precache or from a runtime cache. The page that loads is the app's own `index.html` from Netlify's SPA fallback redirect (doc 05), so the router then renders the right auth screen.
2. **Offline:** the navigation fails, so the service worker answers with the offline fallback, and the fallback shows the auth state: **"You're offline. Signing in needs a connection."** (with the same text in es-US from the message files). No form is shown and no stale reset or callback page appears. Browsing the cached match list is still reachable through the normal app shell. Doc 08 §6 `err.offline` says "Logging in needs a connection". It is the in-form banner and a different surface, but the wording should be aligned (ux-designer-apple-hig).
3. **In-app navigation does not reach the service worker.** Opening the sign-in sheet or moving from Account to `/auth/login` with the router is a client-side route change, so there is no fetch event. Only a full page load (typing the URL, the reset email link, the return from Google, a reload on an auth URL) is a navigation request. The offline check for the sheet is the `navigator.onLine` plus failed-request handling in doc 08 §6.
4. **Supabase Auth calls** (`/auth/v1/token`, `/auth/v1/verify`, `/auth/v1/recover`, `/auth/v1/signup`, `/auth/v1/authorize`) are `fetch` requests, or for `authorize` a full redirect, to another origin. They use the same network-only rule as every Supabase call. Do not add any Supabase host to a caching route. Also never cache the `/auth/callback` response and never put the `code` or `token_hash` in a cache key we control.

**How this fits Workbox's `navigateFallback` (to verify, not sourced in our knowledge folder).** `vite-plugin-pwa` in `generateSW` mode sets up a `NavigationRoute` that answers every navigation with the precached `index.html`. That is exactly what we must not do for `/auth/*`. Workbox's `navigateFallbackDenylist` option is meant to exclude URL patterns from that route, so the plan is:

```ts
// vite.config.ts, workbox section (shape to verify against the installed vite-plugin-pwa / Workbox version)
workbox: {
  navigateFallback: '/index.html',
  navigateFallbackDenylist: [/^\/auth\//, /^\/api\//],
  // plus a runtime route for denied /auth/* navigations: NetworkOnly,
  // with a catch handler that returns the precached offline page
}
```

Things to check when this is built:

- That a denied navigation really falls through to the network, and that nothing else (a precache route with `directoryIndex` or `ignoreURLParametersMatching`) answers it. Test with the Playwright check below.
- With the denylist alone, an offline `/auth/*` navigation simply fails (the browser's offline error page). The "You're offline" state needs the extra runtime route and catch handler (or a custom service worker with `injectManifest`). Which of the two vite-plugin-pwa options we use is a frontend-engineer and pwa-engineer decision when the plugin is set up. Not decided yet.
- The denylist patterns match against the path plus query string. Confirm that `/auth/reset?token_hash=...&type=recovery` is denied.
- The offline page must be one fixed precached asset. It must not echo the query string back.

**Playwright checks to add (doc 07):** (a) with the service worker in control, a navigation to `/auth/reset?token_hash=x&type=recovery` hits the network (assert with a route handler that counts the request) and is not answered by the worker; (b) with the context offline, `/auth/login` shows the offline state text and no form; (c) after the check, `caches.keys()` and the cache contents contain no `/auth/` URL and no `supabase.co` URL.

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
- [ ] **Auth routes and the service worker (D22).** `/auth/*` is network-only online, and offline shows "You're offline. Signing in needs a connection." No `/auth/` or `supabase.co` URL appears in Cache Storage (§4.1).
- [ ] **(to verify, real iPhone) Google sign-in round trip from the installed PWA.** From the Home Screen app, tap Continue with Google and finish on Google. Check: (1) does the return to `/auth/callback` land back in the standalone app or in Safari? (2) does the PKCE code verifier survive, so that the session is created (it is stored in the browser storage of the context that started the sign-in; an installed iOS PWA and Safari may not share storage, to verify)? (3) is the person signed in afterwards, and does `returnTo` from `sessionStorage` still work? Record the iOS version and the result here.
- [ ] **(to verify, real Android) The same Google round trip** from the installed PWA (Chrome WebAPK, and Samsung Internet if available): does the return open inside the installed app or in a browser tab, and does the sign-in complete? Record the device and result here.
- [ ] **(to verify, real iPhone and Android) Reset link opened from the Mail app while the PWA is installed.** Open the `/auth/reset` link from the email. Check: which app opens it (Safari, the in-app browser or the PWA; links normally open in the default browser, whether an installed iOS PWA can capture them is not known), and whether the `token_hash` plus `verifyOtp` on submit still works there. The `token_hash` link does not depend on a stored PKCE verifier (doc 08 §4.4), so it should work in any browser (to verify). After saving the new password, check the person is signed in in the browser that opened it, and then what happens when they open the installed PWA (they may need to log in again there).

**If the iPhone Google round trip breaks (fallback, to verify before relying on it).** The plan is to start Google sign-in in the same window (a normal redirect, not a popup or a new window), so the PKCE verifier is written and read by the same browser context. If the return then lands in Safari instead of the installed app, or the session is not created, the documented behaviour is: the person finishes signing in in Safari, then closes Safari and reopens WatchParty from the Home Screen. Whether the installed app then shows them as signed in depends on whether it shares storage with Safari, which is not confirmed. If it does not, they log in again with email and password inside the app. Do not promise more than what the device test shows. Report the result to security-engineer and frontend-engineer, who own the sign-in code (doc 08 §10).

- [ ] Lighthouse: performance and accessibility ≥ 90 on a mobile profile. Check installability in DevTools (Application → Manifest) and with the Playwright test in doc 07. (To verify: whether the Lighthouse version you run still has a separate "PWA" category. Nothing in our knowledge folder confirms it was removed.)
