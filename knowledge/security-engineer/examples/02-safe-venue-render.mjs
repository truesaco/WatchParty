// Example 2: render owner-written text safely and build a directions link that cannot become javascript:.
// In the browser use textContent / createTextNode (OWASP safe sinks). This Node test checks the same logic
// for the string-building parts we unit-test, then renders in Chromium to prove no script runs.
// Run: node knowledge/security-engineer/examples/02-safe-venue-render.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

export function directionsUrl({ lat, lng, name }, platform) {
  const la = Number(lat), lo = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) return null;
  const q = encodeURIComponent(name ?? '');
  return platform === 'ios'
    ? `https://maps.apple.com/?daddr=${la},${lo}&q=${q}`
    : `https://www.google.com/maps/dir/?api=1&destination=${la},${lo}`;
}

const evil = { name: '"><img src=x onerror=alert(1)>', lat: '25.7617', lng: '-80.1918', special: '<script>window.pwned=1</script>2x1 beers' };
assert.equal(directionsUrl({ ...evil, lat: 'javascript:alert(1)' }), null);
const url = directionsUrl(evil, 'ios');
assert.ok(url.startsWith('https://maps.apple.com/?daddr=25.7617,-80.1918&q=%22%3E%3Cimg'));

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<ul id="venues"></ul>');
const result = await page.evaluate(({ v, href }) => {
  const li = document.createElement('li');
  const h = document.createElement('h3'); h.textContent = v.name;            // safe sink
  const p = document.createElement('p'); p.textContent = v.special;          // safe sink
  const a = document.createElement('a'); a.href = href; a.textContent = 'Directions'; a.rel = 'noopener';
  li.append(h, p, a); document.querySelector('#venues').append(li);
  return { pwned: window.pwned ?? null, imgs: document.images.length, text: p.textContent, scheme: new URL(a.href).protocol };
}, { v: evil, href: url });
await browser.close();
assert.deepEqual(result, { pwned: null, imgs: 0, text: evil.special, scheme: 'https:' });
console.log(result);
console.log('OK: payloads render as text, no script ran, link is https only');
