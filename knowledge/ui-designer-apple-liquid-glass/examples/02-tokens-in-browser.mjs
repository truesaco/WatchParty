// Example 2: load tokens.css in Chromium, render the glass tab bar over content, and verify:
// light/dark tokens switch, glass uses backdrop-filter, tab items are >= 44px, and a screenshot is produced.
// Run: node knowledge/ui-designer-apple-liquid-glass/examples/02-tokens-in-browser.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');

const css = await readFile(new URL('./tokens.css', import.meta.url), 'utf8');
const html = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><style>${css}
body{margin:0;font:var(--text-body)/1.35 var(--font-body);background:var(--bg);color:var(--label)}
.hero{height:420px;background:linear-gradient(135deg,#ef0107,#f7b5cd 50%,#1d428a)}
.card{background:var(--surface);margin:12px;padding:16px;border-radius:var(--radius-card)}
.tab-bar{display:flex;justify-content:space-around;padding:6px}
.tab-bar a{min-width:var(--tap-min);min-height:var(--tap-min);display:grid;place-items:center;color:var(--label);text-decoration:none;font-size:var(--text-caption);font-weight:600}
</style></head><body><div class="hero"></div><div class="card">Brickell Pitch Bar (Demo) · Sound on</div>
<nav class="tab-bar glass" aria-label="Main"><a href="#" aria-current="page">Matches</a><a href="#">Bars</a><a href="#">Saved</a></nav></body></html>`;

const browser = await chromium.launch();
for (const colorScheme of ['light', 'dark']) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, colorScheme });
  await page.setContent(html);
  const s = await page.locator('.tab-bar').evaluate((el) => { const c = getComputedStyle(el); return { bg: c.backgroundColor, bf: c.backdropFilter || c.webkitBackdropFilter }; });
  assert.match(s.bf, /blur\(24px\)/);
  assert.equal(s.bg, colorScheme === 'light' ? 'rgba(255, 255, 255, 0.72)' : 'rgba(28, 28, 30, 0.72)');
  for (const a of await page.locator('.tab-bar a').all()) { const b = await a.boundingBox(); assert.ok(b.width >= 44 && b.height >= 44); }
  const file = join(tmpdir(), `glass-${colorScheme}.png`);
  await page.screenshot({ path: file });
  console.log(colorScheme, s, 'screenshot:', file);
  await page.close();
}
await browser.close();
console.log('OK: tokens switch with color scheme, glass blur applied, tab targets >= 44px');
