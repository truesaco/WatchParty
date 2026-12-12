// Example 2: prove the service worker works: load online, go offline, reload, still see matches.
// Uses the preinstalled Playwright + Chromium and a tiny local server (localhost counts as secure).
// Run: node knowledge/pwa-engineer/examples/02-offline-test.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
// The project will add @playwright/test as a devDependency; here we use the globally installed copy.
const { chromium } = createRequire(import.meta.url)('playwright');
import { manifest } from './01-validate-manifest.mjs';

const dir = new URL('./offline-demo/', import.meta.url);
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  if (path === '/api/matches') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ matches: [{ home: 'Arsenal', away: 'Bournemouth' }] })); }
  if (path === '/manifest.webmanifest') { res.writeHead(200, { 'content-type': 'application/manifest+json' }); return res.end(JSON.stringify(manifest)); }
  const file = path === '/' ? 'index.html' : path.slice(1);
  try { const body = await readFile(new URL(file, dir)); res.writeHead(200, { 'content-type': types[file.slice(file.lastIndexOf('.'))] ?? 'text/plain' }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
}).listen(0);
const base = `http://localhost:${server.address().port}`;

const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();
try {
  await page.goto(base + '/');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null || navigator.serviceWorker.ready);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();                                   // now controlled: /api/matches goes through networkFirst and is cached
  await page.getByText('Arsenal vs Bournemouth').waitFor();
  await context.setOffline(true);
  await page.reload();
  await page.getByText('Arsenal vs Bournemouth').waitFor({ timeout: 5000 });
  const status = await page.locator('#status').textContent();
  if (!/Offline/.test(status)) throw new Error('expected offline status, got: ' + status);
  console.log('status:', status);
  console.log('OK: page and match list load offline from the service worker cache');
} finally {
  await browser.close();
  server.close();
}
