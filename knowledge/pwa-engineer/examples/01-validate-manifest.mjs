// Example 1: WatchParty manifest + a checker for the MDN/web.dev install criteria.
// The manifest must match docs/04-pwa-installability.md §2, which is authoritative.
// Run: node knowledge/pwa-engineer/examples/01-validate-manifest.mjs
import assert from 'node:assert/strict';

export const manifest = {
  id: '/',
  name: 'WatchParty – Soccer bars in South Florida',
  short_name: 'WatchParty',
  description: 'Find South Florida bars showing the match.',
  start_url: '/?source=pwa',
  scope: '/',
  display: 'standalone',
  background_color: '#0B1F14',
  theme_color: '#0B1F14',
  lang: 'en-US',
  icons: [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};

export function checkInstallable(m) {
  const problems = [];
  if (!m.name && !m.short_name) problems.push('name or short_name required');
  const sizes = new Set((m.icons ?? []).flatMap((i) => i.sizes.split(/\s+/)));
  for (const s of ['192x192', '512x512']) if (!sizes.has(s)) problems.push(`icon ${s} required`);
  if (!m.start_url) problems.push('start_url required');
  if (!['fullscreen', 'standalone', 'minimal-ui', 'window-controls-overlay'].includes(m.display) && !m.display_override)
    problems.push('display must be fullscreen|standalone|minimal-ui|window-controls-overlay');
  if (m.prefer_related_applications === true) problems.push('prefer_related_applications must be false or absent');
  if (!m.id) problems.push('(recommended) id missing');
  if (m.short_name && m.short_name.length > 12) problems.push('(advice) short_name may be truncated on the home screen');
  return problems;
}

assert.deepEqual(checkInstallable(manifest), []);
assert.deepEqual(checkInstallable({ name: 'x', start_url: '/', display: 'browser', icons: [{ src: 'a', sizes: '192x192' }] }),
  ['icon 512x512 required', 'display must be fullscreen|standalone|minimal-ui|window-controls-overlay', '(recommended) id missing']);
console.log(JSON.stringify(manifest, null, 2));
console.log('OK: manifest meets the Chromium install criteria');
