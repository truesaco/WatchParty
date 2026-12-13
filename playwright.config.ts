// WatchParty e2e (doc 07, D17: run in the development session before pushing app changes; not in CI).
// Runs against `vite preview` of the built dist/ (run `npm run build` first). Every network call is mocked in the
// tests with page.route (tests/e2e/helpers.ts): no TheSportsDB, Claude, GitHub or live Supabase (D7).
// iPhone 13 and Pixel 7 profiles run on Chromium (WebKit is not installed here): real Safari is a manual check.
import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'off',
    locale: 'en-US',
    timezoneId: 'America/New_York',
    colorScheme: 'light',
    serviceWorkers: 'block', // only the offline spec turns the service worker on
  },
  projects: [
    { name: 'iphone-13', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } },
    { name: 'pixel-7', use: { ...devices['Pixel 7'] } },
    {
      name: 'narrow-320',
      use: { ...devices['Pixel 7'], viewport: { width: 320, height: 640 } },
    },
  ],
  webServer: {
    command: `npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
