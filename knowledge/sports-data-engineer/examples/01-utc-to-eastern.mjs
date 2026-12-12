// Example 1: TheSportsDB strTimestamp (UTC, no "Z") -> Eastern time display and day grouping.
// Run: node knowledge/sports-data-engineer/examples/01-utc-to-eastern.mjs
import assert from 'node:assert/strict';

const ET = 'America/New_York';
export const parseTsdbTimestamp = (ts) => new Date(ts.endsWith('Z') ? ts : ts + 'Z');
export const formatKickoff = (d, locale = 'en-US') =>
  new Intl.DateTimeFormat(locale, {
    timeZone: ET, weekday: 'short', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  }).format(d);
export const etDayKey = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: ET }).format(d);

// Winter (EST, UTC-5)
const epl = parseTsdbTimestamp('2026-12-13T14:00:00');
assert.equal(epl.toISOString(), '2026-12-13T14:00:00.000Z');
assert.match(formatKickoff(epl), /Sun, Dec 13, 9:00\sAM EST/);

// Summer (EDT, UTC-4): the same UTC clock time is one hour later in Miami
const mls = parseTsdbTimestamp('2026-07-11T14:00:00');
assert.match(formatKickoff(mls), /10:00\sAM EDT/);

// A 01:00 UTC kickoff on the 14th belongs to the evening of the 13th in Miami
const late = parseTsdbTimestamp('2026-12-14T01:00:00');
assert.equal(late.toISOString().slice(0, 10), '2026-12-14'); // UTC date (wrong for grouping)
assert.equal(etDayKey(late), '2026-12-13');                    // Eastern date (right)
assert.match(formatKickoff(late), /Sun, Dec 13, 8:00\sPM EST/);

// Spanish UI
console.log('es-US:', formatKickoff(epl, 'es-US'));
console.log('en-US:', formatKickoff(epl));
console.log('OK: UTC -> Eastern conversion, DST and day grouping are correct');
