// NOTE: v1 has no geolocation (D18: city filter) and no venues function (D15). The geolocation paths below are a reference for the later "Bars near me" feature.
// Worked example: a mobile E2E check of the "find a bar" flow with emulation.
// It shows what good looks like:
//   - a device descriptor (Pixel 7) with the time zone pinned to America/New_York;
//   - every backend call mocked with page.route (no TheSportsDB, no production);
//   - the geolocation granted and denied paths;
//   - the offline banner after context.setOffline(true).
// Run: node 01-mobile-e2e-emulation.mjs   (uses the pre-installed Chromium)
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const ORIGIN = 'https://watchparty.test';
// Recorded fixture: kickoff is stored in UTC (14:00Z = 9:00 AM Eastern in December).
const MATCHES = [{ id: 'm1', home: 'Arsenal', away: 'Bournemouth', kickoff_utc: '2026-12-13T14:00:00Z' }];
const BARS = [{ id: 'b1', name: 'Goal Line Tavern (Demo)', sound: true, km: 1.2 }];

const PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><title>WatchParty test page</title>
<main><h1>Matches</h1><ul id="m"></ul><p id="near" role="status"></p><ul id="b"></ul>
<p id="off" role="status" hidden>You're offline. Showing saved matches.</p></main>
<script>
const fmt = new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',hour:'numeric',minute:'2-digit'});
fetch('/.netlify/functions/matches').then(r=>r.json()).then(ms=>{
  m.innerHTML=''; for (const x of ms){const li=document.createElement('li');
  li.textContent = x.home+' vs '+x.away+' · '+fmt.format(new Date(x.kickoff_utc)); m.append(li);} });
navigator.geolocation.getCurrentPosition(
  p => fetch('/.netlify/functions/bars?lat='+p.coords.latitude+'&lng='+p.coords.longitude)
        .then(r=>r.json()).then(bs=>{near.textContent='Bars near you'; for(const x of bs){const li=document.createElement('li'); li.textContent=x.name; b.append(li);} }),
  () => { near.textContent = 'Location is off. Enter a ZIP code to find bars.'; });
addEventListener('offline', ()=> off.hidden=false); addEventListener('online', ()=> off.hidden=true);
</script></html>`;

async function newContext(browser, extra) {
  const ctx = await browser.newContext({
    ...devices['Pixel 7'],            // viewport, UA, isMobile, hasTouch
    locale: 'en-US',
    timezoneId: 'America/New_York',   // pin: the CI machine's zone must not matter
    ...extra,
  });
  const seen = [];
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url());
    seen.push(url.host + url.pathname);
    if (url.origin !== ORIGIN) return route.abort();          // nothing leaves the test
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: PAGE });
    if (url.pathname === '/.netlify/functions/matches') return route.fulfill({ json: MATCHES });
    if (url.pathname === '/.netlify/functions/bars') return route.fulfill({ json: BARS });
    return route.fulfill({ status: 404, body: '' });
  });
  return { ctx, seen };
}

const browser = await chromium.launch();
try {
  // 1) Granted geolocation (Miami) → bars list; kickoff shown in Eastern time.
  {
    const { ctx, seen } = await newContext(browser, {
      geolocation: { latitude: 25.7617, longitude: -80.1918 }, permissions: ['geolocation'],
    });
    const page = await ctx.newPage();
    await page.goto(ORIGIN + '/');
    await page.getByText('Arsenal vs Bournemouth').waitFor();
    assert.equal(await page.locator('#m li').innerText(), 'Arsenal vs Bournemouth · Sun 9:00 AM');
    await page.getByText('Goal Line Tavern (Demo)').waitFor();
    assert.ok(seen.some(s => s.includes('thesportsdb')) === false, 'no TheSportsDB calls from the browser');
    assert.equal(page.viewportSize().width, 412, 'Pixel 7 viewport');

    // 2) Offline after first load → banner appears; back online → banner hides.
    await ctx.setOffline(true);
    await page.locator('#off').waitFor({ state: 'visible' });
    await ctx.setOffline(false);
    await page.locator('#off').waitFor({ state: 'hidden' });
    await ctx.close();
    console.log('PASS granted geolocation, Eastern time, mocked APIs, offline banner');
  }
  // 3) Denied geolocation (no permission granted) → ZIP fallback, never a dead end.
  {
    const { ctx } = await newContext(browser, {});
    const page = await ctx.newPage();
    await page.goto(ORIGIN + '/');
    await page.getByText('Enter a ZIP code').waitFor();
    assert.equal(await page.locator('#b li').count(), 0);
    await ctx.close();
    console.log('PASS denied geolocation shows the ZIP fallback');
  }
} finally { await browser.close(); }
