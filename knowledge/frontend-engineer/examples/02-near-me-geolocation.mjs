// NOTE: "Bars near me" is NOT in v1 (D18: city filter, no geolocation). Kept as a reference for the later feature.
// Example 2: "Bars near me" asks for location only on tap; denial shows an area picker and a polite status.
// Run: node knowledge/frontend-engineer/examples/02-near-me-geolocation.mjs
import assert from 'node:assert/strict';
import { withPage } from './_serve.mjs';

await withPage({ permissions: ['geolocation'], geolocation: { latitude: 25.7617, longitude: -80.1918 } }, async (page) => {
  await page.getByRole('button', { name: 'Bars near me' }).click();
  await page.getByRole('status').filter({ hasText: '3 bars found' }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.lastPosition), [25.7617, -80.1918]);
  assert.equal(await page.locator('#fallback').isHidden(), true);
  console.log('granted ->', await page.getByRole('status').textContent());
});
await withPage({ permissions: [] }, async (page) => {           // no permission granted = denied in headless Chromium
  await page.getByRole('button', { name: 'Bars near me' }).click();
  await page.getByLabel('Choose an area').waitFor();
  const status = await page.getByRole('status').textContent();
  assert.match(status, /Choose an area instead/);
  console.log('denied  ->', status);
});
console.log('OK: granted path lists bars; denied path offers an area picker (no dead end)');
