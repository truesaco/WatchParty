// Example 3: toggle chips use aria-pressed with fixed labels, update a polite live region, are >= 44x44 px,
// and drop transitions when the user prefers reduced motion.
// Run: node knowledge/frontend-engineer/examples/03-filter-chips-a11y.mjs
import assert from 'node:assert/strict';
import { withPage } from './_serve.mjs';

await withPage({}, async (page) => {
  const sound = page.getByRole('button', { name: 'Sound on' });
  assert.equal(await sound.getAttribute('aria-pressed'), 'false');
  await sound.click();
  assert.equal(await page.getByRole('button', { name: 'Sound on', pressed: true }).count(), 1);
  assert.equal(await sound.textContent(), 'Sound on');                     // label unchanged
  await page.getByRole('status').filter({ hasText: '2 bars found' }).waitFor();
  await page.getByRole('button', { name: 'Has specials' }).click();
  await page.getByRole('status').filter({ hasText: '1 bar found' }).waitFor();
  for (const b of await page.locator('.chip').all()) {
    const box = await b.boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44, 'touch target >= 44px');
  }
  assert.equal(await sound.evaluate((el) => getComputedStyle(el).transitionDuration), '0.2s');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await sound.evaluate((el) => getComputedStyle(el).transitionDuration), '1e-05s');
  console.log('status:', await page.getByRole('status').textContent());
});
console.log('OK: aria-pressed toggles, live region counts, 44px targets, reduced motion honored');
