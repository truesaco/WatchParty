// Worked example: Featured labeling and ordering rules from docs/03, as code and tests.
//   - the label is text ("Featured" / "Destacado"), part of the card's accessible name;
//   - Featured only boosts bars that actually show the selected match;
//   - an expired featured_until removes the label and the boost together.
// Run: node 03-featured-label.mjs
import assert from 'node:assert/strict';

const LABEL = { 'en-US': 'Featured', 'es-US': 'Destacado' };

export function isFeatured(bar, now) {
  return bar.featured_until !== null && new Date(bar.featured_until) > now;   // one field drives both
}
export function cardModel(bar, locale, now) {
  const featured = isFeatured(bar, now);
  const label = featured ? LABEL[locale] : null;
  const sound = locale === 'es-US' ? (bar.sound ? 'con sonido' : 'sin sonido') : (bar.sound ? 'sound on' : 'sound off');
  return { name: bar.name, label, ariaLabel: [bar.name, label, sound].filter(Boolean).join(', ') };
}
export function orderBars(bars, matchId, now) {
  return bars
    .filter(b => b.matches.includes(matchId))                       // never list a bar for a match it doesn't show
    .sort((a, b) => (isFeatured(b, now) - isFeatured(a, now)) || a.km - b.km);
}

const now = new Date('2026-12-13T12:00:00Z');
const bars = [
  { name: 'Goal Line Tavern (Demo)', km: 0.8, sound: true,  matches: ['ucl1'], featured_until: null },
  { name: 'La Peña Bar (Demo)',      km: 2.5, sound: true,  matches: ['ucl1'], featured_until: '2026-12-20T05:00:00Z' },
  { name: 'Corner Kick Pub (Demo)',  km: 0.3, sound: false, matches: ['epl1'], featured_until: '2026-12-20T05:00:00Z' },
  { name: 'Old Boots (Demo)',        km: 1.0, sound: false, matches: ['ucl1'], featured_until: '2026-12-01T05:00:00Z' },
];

const list = orderBars(bars, 'ucl1', now).map(b => b.name);
assert.deepEqual(list, ['La Peña Bar (Demo)', 'Goal Line Tavern (Demo)', 'Old Boots (Demo)']);
assert.ok(!list.includes('Corner Kick Pub (Demo)'), 'Featured never adds a bar to a match it does not show');

assert.deepEqual(cardModel(bars[1], 'en-US', now), { name: 'La Peña Bar (Demo)', label: 'Featured', ariaLabel: 'La Peña Bar (Demo), Featured, sound on' });
assert.equal(cardModel(bars[1], 'es-US', now).ariaLabel, 'La Peña Bar (Demo), Destacado, con sonido');
assert.equal(cardModel(bars[3], 'en-US', now).label, null, 'expired: no label');
console.log('PASS order:', list.join(' > '));
console.log('PASS labels: text + accessible name in en-US and es-US; expired featured_until drops label and boost');
