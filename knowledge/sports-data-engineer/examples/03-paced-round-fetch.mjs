// Example 3: the refresh plan for one league with >= 2.1 s between calls and the intRound=0 fallback.
// fetch is injected, so this runs offline with a fake API and a fake clock.
// Run: node knowledge/sports-data-engineer/examples/03-paced-round-fetch.mjs
import assert from 'node:assert/strict';

const BASE = 'https://www.thesportsdb.com/api/v1/json/123/';
const GAP_MS = 2100;

export function makeClient({ fetchJson, sleep, now }) {
  let last = -Infinity;
  return async (path) => {
    const wait = last + GAP_MS - now();
    if (wait > 0) await sleep(wait);
    last = now();
    return fetchJson(BASE + path);
  };
}

const etDates = (start, n) => Array.from({ length: n }, (_, i) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(start.getTime() + i * 864e5)));

export async function fetchLeague(call, leagueId, today) {
  const next = (await call(`eventsnextleague.php?id=${leagueId}`))?.events?.[0];
  if (!next) return [];                                   // off-season
  const round = Number(next.intRound);
  if (round > 0) {
    const a = await call(`eventsround.php?id=${leagueId}&r=${round}&s=${next.strSeason}`);
    const b = await call(`eventsround.php?id=${leagueId}&r=${round + 1}&s=${next.strSeason}`);
    return [...(a?.events ?? []), ...(b?.events ?? [])];
  }
  const out = [];                                          // intRound=0: playoffs, finals, friendlies
  for (const d of etDates(today, 7)) out.push(...((await call(`eventsday.php?d=${d}&l=${leagueId}`))?.events ?? []));
  return out;
}

// Fake API + fake clock
let clock = 0; const calls = [];
const fake = {
  now: () => clock,
  sleep: async (ms) => { clock += ms; },
  fetchJson: async (url) => {
    calls.push({ url: url.replace(BASE, ''), at: clock });
    if (url.includes('eventsnextleague.php?id=4328')) return { events: [{ intRound: '15', strSeason: '2026-2027' }] };
    if (url.includes('eventsnextleague.php?id=4346')) return { events: [{ intRound: '0', strSeason: '2026-2027' }] };
    if (url.includes('eventsround')) return { events: [{ idEvent: url }] };
    if (url.includes('eventsday')) return { events: null };
    return null;
  },
};
const call = makeClient(fake);
const epl = await fetchLeague(call, 4328, new Date('2026-12-12T15:00:00Z'));
assert.equal(epl.length, 2);
const mls = await fetchLeague(call, 4346, new Date('2026-12-12T15:00:00Z'));
assert.equal(mls.length, 0);
assert.equal(calls.length, 3 + 1 + 7);
for (let i = 1; i < calls.length; i++) assert.ok(calls[i].at - calls[i - 1].at >= GAP_MS, 'calls too close');
assert.equal(calls[4].url, 'eventsday.php?d=2026-12-12&l=4346');
console.log(calls.map((c) => `${(c.at / 1000).toFixed(1)}s ${c.url}`).join('\n'));
console.log(`OK: ${calls.length} calls, all >= ${GAP_MS} ms apart (${(clock / 1000).toFixed(1)} s total -> needs a background function)`);
