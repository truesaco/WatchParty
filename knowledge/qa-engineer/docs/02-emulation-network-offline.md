# Emulation: locale, time zone, geolocation, offline, color scheme; network mocking

Sources:
- https://playwright.dev/docs/emulation (source: https://github.com/microsoft/playwright/blob/main/docs/src/emulation.md)
- https://playwright.dev/docs/network (source: docs/src/network.md)
- https://playwright.dev/docs/api/class-browsercontext (source: docs/src/api/class-browsercontext.md)
Retrieved: 2026-12-12

## What the docs say

- **Locale and time zone**: `test.use({ locale: 'de-DE', timezoneId: 'Europe/Berlin' })`. Both are set per browser context. They change `Intl` output and `Date` display in the page.
- **Geolocation**: "Grant `"geolocation"` permissions and set geolocation to a specific area".
  - Set it in config: `use: { geolocation: { longitude, latitude }, permissions: ['geolocation'] }`.
  - Change it mid-test with `context.setGeolocation({...})`.
  - `context.clearPermissions()` removes grants, so you can test the denied path. Without a grant, the page sees a permission error.
- **Offline**: `use: { offline: true }` in config, or `context.setOffline(true)` during a test.
  - It emulates the network being offline for the whole browser context.
  - The docs warn that WebSocket behaviour while offline differs by browser: "Do not rely on offline emulation to test WebSocket message loss".
- **Color scheme**: `colorScheme: 'dark'` in config, or `page.emulateMedia({ colorScheme: 'dark' })`. `reducedMotion: 'reduce'` is also available through emulateMedia.
- **Network mocking**: `page.route(url, route => route.fulfill({ status, contentType, body }))` answers a request without it reaching the network. `route.abort()` makes it fail. `context.route` applies to every page in the context.
  - Docs example: `await page.route('**/api/fetch_data', route => route.fulfill({ status: 200, body: testData }))`.

## What this means for WatchParty

- Pin `timezoneId: 'America/New_York'` in every project. The kickoff time shown must match Eastern time regardless of the CI machine's zone. Assert a known UTC fixture → ET string.
- v1 has no location (D18): test the city filter instead (Miami shows Miami venues only, "All cities" shows all, Featured first) and assert that no geolocation prompt appears. When "Bars near me" comes later, the near-me flow has three paths, and each needs a test:
  - granted, with Miami coordinates;
  - denied, through `clearPermissions`, where the app must still offer the ZIP or neighborhood fallback;
  - moved, through `setGeolocation`.
- Test offline with `setOffline(true)` after a first online load, so the service worker can cache the shell. Then reload and expect the shell plus the "You're offline" banner.
- Mock every `/.netlify/functions/*` and Supabase call with recorded fixtures, so tests are deterministic and cost nothing.
