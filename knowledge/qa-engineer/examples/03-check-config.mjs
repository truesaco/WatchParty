// Checks 03-playwright.config.ts against the rules in docs/01 and 02 using a tiny
// stub of @playwright/test, and checks that the device names exist in Playwright.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { devices } = createRequire(import.meta.url)('playwright');

const src = readFileSync(new URL('./03-playwright.config.ts', import.meta.url), 'utf8')
  .replace(/^import .*$/m, '')
  .replace('export default', 'return');
const cfg = new Function('defineConfig', 'devices', 'process', src)(c => c, devices, { env: { CI: '1' } });

assert.equal(cfg.forbidOnly, true);
assert.equal(cfg.retries, 2);
assert.equal(cfg.use.trace, 'on-first-retry');
assert.equal(cfg.use.timezoneId, 'America/New_York');
assert.ok(!/netlify\.app|watchparty\.(com|app)/.test(cfg.use.baseURL), 'never production');
assert.equal(cfg.webServer.reuseExistingServer, false, 'CI starts a fresh server');
const byName = Object.fromEntries(cfg.projects.map(p => [p.name, p.use]));
assert.equal(byName.iphone.defaultBrowserType, 'webkit');
assert.equal(byName.android.defaultBrowserType, 'chromium');
assert.equal(byName['android-es'].locale, 'es-US', 'override after spread wins');
assert.equal(byName.iphone.isMobile, true);
console.log('PASS config: CI settings, Eastern time, iPhone=webkit, Android=chromium, es-US override');
