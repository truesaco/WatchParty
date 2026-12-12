// Worked example: the shape of WatchParty's playwright.config.ts.
// Every option here is taken from the Playwright docs (see ../docs/01 and 02).
// Checked by 03-check-config.mjs (which parses this file's settings without @playwright/test).
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,           // a stray test.only fails CI
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:4173',     // local preview build, never production (D3)
    trace: 'on-first-retry',              // cheap: only retried tests record a trace
    locale: 'en-US',
    timezoneId: 'America/New_York',       // kickoff times must render in Eastern time
  },
  projects: [
    { name: 'iphone',  use: { ...devices['iPhone 13'] } },   // WebKit
    { name: 'android', use: { ...devices['Pixel 7'] } },     // Chromium
    { name: 'android-es', use: { ...devices['Pixel 7'], locale: 'es-US' } },  // override AFTER the spread
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    env: { VITE_USE_FIXTURES: '1' },      // app reads recorded fixtures; no TheSportsDB (D7)
  },
});
