// Example 1: kickoff shows Eastern time even when the phone is in another zone, with a UTC <time datetime>.
// Run: node knowledge/frontend-engineer/examples/01-kickoff-time.mjs
import assert from 'node:assert/strict';
import { withPage } from './_serve.mjs';

for (const timezoneId of ['America/New_York', 'Europe/Madrid', 'America/Lima']) {
  await withPage({ timezoneId, locale: 'en-US' }, async (page) => {
    const t = page.locator('#kickoff time');
    assert.equal(await t.getAttribute('datetime'), '2026-12-13T14:00:00.000Z');
    assert.match(await t.textContent(), /^Sun, Dec 13, 9:00\sAM EST$/);
    console.log(timezoneId.padEnd(17), '->', await t.textContent());
  });
}
await withPage({ timezoneId: 'America/New_York' }, async (page) => {
  await page.evaluate(() => { document.documentElement.lang = 'es-US'; renderKickoff('2026-12-13T14:00:00Z'); });
  const es = await page.locator('#kickoff time').textContent();
  assert.match(es, /dom.*13.*dic.*9:00/);
  console.log('es-US            ->', es);
});
console.log('OK: same Eastern kickoff in every device time zone; Spanish formatting works');
