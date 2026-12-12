// Worked example: compute WatchParty's core marketplace metrics (docs/02) from
// anonymous event rows. No personal data: fan ids are random per-install ids.
// Run: node 02-metrics.mjs
import assert from 'node:assert/strict';

/** Match coverage: share of upcoming matches with >= 1 approved listing. */
export function matchCoverage(matches, listings) {
  const listed = new Set(listings.filter(l => l.approved).map(l => l.match_id));
  return matches.length ? matches.filter(m => listed.has(m.id)).length / matches.length : 0;
}
/** Depth per match: median approved listing bars per covered match. */
export function depthPerMatch(listings) {
  const per = {};
  for (const l of listings) if (l.approved) per[l.match_id] = (per[l.match_id] ?? 0) + 1;
  return median(Object.values(per));
}
/** Time to bar: median seconds from match_open to the first directions_tap in the same session. */
export function timeToBar(events) {
  const open = {}, out = [];
  for (const e of [...events].sort((a, b) => a.t - b.t)) {
    if (e.type === 'match_open') open[e.session] ??= e.t;
    if (e.type === 'directions_tap' && open[e.session] !== undefined) { out.push(e.t - open[e.session]); delete open[e.session]; }
  }
  return median(out);
}
/** Top-bar share: share of directions taps going to the top 3 bars. */
export function topBarShare(events, n = 3) {
  const c = {};
  for (const e of events) if (e.type === 'directions_tap') c[e.bar] = (c[e.bar] ?? 0) + 1;
  const counts = Object.values(c).sort((a, b) => b - a), total = counts.reduce((a, b) => a + b, 0);
  return total ? counts.slice(0, n).reduce((a, b) => a + b, 0) / total : 0;
}
/** Directions retention: fans active (tap) in week 0 who tap again in weeks 1-4. */
export function directionsRetention(events, week0Start) {
  const W = 7 * 86400, w0 = new Set(), later = new Set();
  for (const e of events) if (e.type === 'directions_tap') {
    const wk = Math.floor((e.t - week0Start) / W);
    if (wk === 0) w0.add(e.fan); else if (wk >= 1 && wk <= 4) later.add(e.fan);
  }
  return w0.size ? [...w0].filter(f => later.has(f)).length / w0.size : 0;
}
function median(xs) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// ---- worked data (made up) ----
const matches = [{ id: 'ucl1' }, { id: 'epl1' }, { id: 'liga1' }, { id: 'mls1' }];
const listings = [
  { match_id: 'ucl1', bar: 'A', approved: true }, { match_id: 'ucl1', bar: 'B', approved: true },
  { match_id: 'ucl1', bar: 'C', approved: true }, { match_id: 'epl1', bar: 'A', approved: true },
  { match_id: 'liga1', bar: 'D', approved: false },           // pending approval: not counted
];
const T0 = 1_800_000_000, D = 86400;
const events = [
  { type: 'match_open', session: 's1', t: T0 },        { type: 'directions_tap', session: 's1', fan: 'f1', bar: 'A', t: T0 + 40 },
  { type: 'match_open', session: 's2', t: T0 + 100 },  { type: 'directions_tap', session: 's2', fan: 'f2', bar: 'B', t: T0 + 190 },
  { type: 'match_open', session: 's3', t: T0 + 200 },  { type: 'directions_tap', session: 's3', fan: 'f3', bar: 'A', t: T0 + 260 },
  { type: 'match_open', session: 's4', t: T0 + 300 },  // opened, never tapped: no time-to-bar sample
  { type: 'directions_tap', session: 's5', fan: 'f1', bar: 'C', t: T0 + 9 * D },   // f1 returns in week 1
  { type: 'directions_tap', session: 's6', fan: 'f4', bar: 'D', t: T0 + 10 * D },
];

assert.equal(matchCoverage(matches, listings), 0.5);           // ucl1, epl1 of 4
assert.equal(depthPerMatch(listings), 2);                      // median of [3, 1]
assert.equal(timeToBar(events), 60);                           // median of [40, 90, 60]
assert.equal(topBarShare(events), 4 / 5);                      // 5 taps: A=2, B=1, C=1, D=1 → top 3 = 4
assert.equal(directionsRetention(events, T0), 1 / 3);          // week 0: f1,f2,f3; back later: f1 (f4 is new)
console.log('coverage 50%, depth 2, time-to-bar 60 s, top-3 share', (topBarShare(events) * 100).toFixed(0) + '%',
  'retention', (directionsRetention(events, T0) * 100).toFixed(0) + '%');
