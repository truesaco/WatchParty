// Worked example: an axe accessibility scan that blocks on WCAG A/AA violations.
// It proves the gate works both ways: a good bar card passes, and a bad one fails
// with named rules (missing button name, low contrast, image without alt).
// Needs: npm i -D @axe-core/playwright     Run: node 02-axe-scan.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const AxeBuilder = require('@axe-core/playwright').default;

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const GOOD = `<!doctype html><html lang="en"><title>Bar</title><main>
<h1>Goal Line Tavern (Demo)</h1>
<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="Bar interior with screens">
<p style="color:#1d1d1f;background:#fff">Sound on · 1.2 mi</p>
<button aria-pressed="false">Sound on only</button>
<a href="https://maps.apple.com/?q=Demo">Directions</a></main></html>`;

const BAD = `<!doctype html><html lang="en"><title>Bar</title><main>
<h1>Goal Line Tavern (Demo)</h1>
<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">
<p style="color:#bbb;background:#fff">Sound on · 1.2 mi</p>
<button><svg width="20" height="20"></svg></button></main></html>`;

async function scan(page, html) {
  await page.setContent(html);
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return r.violations.map(v => v.id).sort();
}

const browser = await chromium.launch();
try {
  // Gotcha: AxeBuilder opens helper pages in the same context, so the page must come
  // from browser.newContext(); browser.newPage() throws "Please use browser.newContext()".
  const context = await browser.newContext();
  const page = await context.newPage();
  const good = await scan(page, GOOD);
  assert.deepEqual(good, [], 'good card has no violations');
  console.log('PASS good bar card: 0 violations');

  const bad = await scan(page, BAD);
  for (const rule of ['button-name', 'color-contrast', 'image-alt']) assert.ok(bad.includes(rule), rule);
  console.log('PASS bad bar card is blocked by:', bad.join(', '));
} finally { await browser.close(); }
