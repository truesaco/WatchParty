// Renders the PWA icons from the logo SVGs in public/brand/ (concept 4a, blue: TV screen with a pitch halfway line
// and centre circle; designed in Claude Design). Uses the preinstalled Chromium through Playwright.
// Run: node scripts/make-icons.mjs   (output is committed in public/icons/, so the build does not need it)
//   icon-192.png, icon-512.png  <- watchparty-blue-icon-rounded.svg  (purpose "any": rounded tile, transparent corners)
//   maskable-512.png            <- watchparty-blue-icon-maskable.svg (full bleed; Android crops it to its own shape)
//   apple-touch-icon-180.png    <- watchparty-blue-icon-maskable.svg (iOS rounds the corners itself; no transparency)
import { chromium } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const brand = (f) => readFileSync(join(root, 'public/brand', f)).toString('base64');
const out = join(root, 'public/icons');
mkdirSync(out, { recursive: true });

const jobs = [
  ['icon-192.png', 'watchparty-blue-icon-rounded.svg', 192],
  ['icon-512.png', 'watchparty-blue-icon-rounded.svg', 512],
  ['maskable-512.png', 'watchparty-blue-icon-maskable.svg', 512],
  ['apple-touch-icon-180.png', 'watchparty-blue-icon-maskable.svg', 180],
];

const browser = await chromium.launch();
for (const [name, svg, size] of jobs) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(
    `<html><body style="margin:0;background:transparent"><img src="data:image/svg+xml;base64,${brand(svg)}" width="${size}" height="${size}" style="display:block"></body></html>`,
  );
  await page.waitForTimeout(100);
  await page.screenshot({ path: join(out, name), omitBackground: true });
  await page.close();
}
await browser.close();
console.log('icons written to public/icons');
