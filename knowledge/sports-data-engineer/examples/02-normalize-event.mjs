// Example 2: normalize a TheSportsDB event into a WatchParty `matches` row (docs/03 schema).
// Uses a recorded fixture: never call TheSportsDB in tests or CI (D7).
// Run: node knowledge/sports-data-engineer/examples/02-normalize-event.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const TRACKED_LEAGUES = new Set(['4328', '4335', '4480', '4481', '4346', '4688', '4562', '4429', '4499', '5515']);

export function normalizeEvent(e) {
  if (!e?.idEvent || !e.strTimestamp) return null;               // skip incomplete rows
  if (!TRACKED_LEAGUES.has(String(e.idLeague))) return null;     // only leagues we show
  const round = Number.parseInt(e.intRound ?? '', 10);
  return {
    tsdb_event_id: String(e.idEvent),
    league_id: String(e.idLeague),
    league_name: e.strLeague,
    season: e.strSeason ?? null,
    round: Number.isFinite(round) && round > 0 ? round : null,     // intRound "0" = playoffs/friendlies
    home_team: e.strHomeTeam,
    away_team: e.strAwayTeam,
    kickoff_utc: new Date(e.strTimestamp.endsWith('Z') ? e.strTimestamp : e.strTimestamp + 'Z').toISOString(),
    venue_name: e.strVenue || null,
    status: e.strStatus || 'NS',
    source: 'thesportsdb',
  };
}

const url = new URL('./fixtures/eventsnextleague-4328.json', import.meta.url);
const { events } = JSON.parse(await readFile(url, 'utf8'));
const row = normalizeEvent(events[0]);
assert.deepEqual(row, {
  tsdb_event_id: '2494142', league_id: '4328', league_name: 'English Premier League',
  season: '2026-2027', round: 15, home_team: 'Arsenal', away_team: 'Bournemouth',
  kickoff_utc: '2026-12-13T14:00:00.000Z', venue_name: 'Emirates Stadium', status: 'NS', source: 'thesportsdb',
});
assert.equal(normalizeEvent({ ...events[0], intRound: '0' }).round, null);
assert.equal(normalizeEvent({ ...events[0], idLeague: '4424' }), null); // MLB: not tracked
assert.equal(normalizeEvent(null), null);
console.log(row);
console.log('OK: normalization matches the matches-table shape');
