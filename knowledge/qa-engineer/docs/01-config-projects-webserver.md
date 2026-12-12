# Playwright config: projects, devices, webServer, retries and traces

Sources (official Playwright docs; the GitHub source files of the same pages):
- https://playwright.dev/docs/test-configuration (source: https://github.com/microsoft/playwright/blob/main/docs/src/test-configuration-js.md)
- https://playwright.dev/docs/test-projects (source: docs/src/test-projects-js.md)
- https://playwright.dev/docs/test-webserver (source: docs/src/test-webserver-js.md)
- https://playwright.dev/docs/trace-viewer (source: docs/src/trace-viewer.md)
Retrieved: 2026-12-12

## What the docs say

- The recommended CI settings in the docs' sample config are:
  - `forbidOnly: !!process.env.CI` exits with an error if a `test.only` is left in.
  - `retries: process.env.CI ? 2 : 0`.
  - `workers: process.env.CI ? 1 : undefined`.
  - `use: { baseURL, trace: 'on-first-retry' }`.
  - `fullyParallel: true` runs all tests in all files in parallel.
- **Projects** run the same tests under different configurations. The docs' example uses `projects: [{ name: 'Mobile Chrome', use: { ...devices['Pixel 5'] } }, { name: 'Mobile Safari', use: { ...devices['iPhone 12'] } }]`.
  - A device descriptor sets the viewport, the userAgent, `deviceScaleFactor`, `isMobile` and `hasTouch`.
  - If you override a property, put it after the spread. The docs warn: "define the `isMobile` property after destructuring `devices`, since devices also define the `isMobile`".
- **webServer** starts your dev server before the tests. You give it a `command`, a `url` (Playwright waits until it answers) and `reuseExistingServer: !process.env.CI`. The command's `env` inherits `process.env` with `PLAYWRIGHT_TEST=1` added. A `webServer` defined at the top level starts regardless of which projects run.
- **Trace**: `trace: 'on-first-retry'` records a trace only when a test is retried, which keeps CI cheap. Open a trace with `npx playwright show-trace trace.zip`.

## What this means for WatchParty

- Projects: `iphone` (WebKit, `devices['iPhone 13']`) and `android` (Chromium, `devices['Pixel 7']`). Both get `locale: 'en-US'` and `timezoneId: 'America/New_York'`. Add an `es` project with `locale: 'es-US'` for the Spanish strings.
- webServer: `npm run preview` (the built Vite app). Never point E2E at production. Every deploy costs credits (D3), and production writes real data.
- E2E never calls TheSportsDB (D7). Mock `/.netlify/functions/*` and Supabase REST with `page.route` (doc 02).
- Keep `trace: 'on-first-retry'`. Attach the trace when you file a defect.
