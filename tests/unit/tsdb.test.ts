import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BACKOFF_429_MS,
  createTsdbClient,
  dedupeRows,
  eventsOf,
  fetchLeagueEvents,
  MAX_CALLS_PER_REFRESH,
  MIN_GAP_MS,
  nextEtDates,
  normalizeEvent,
  refreshMatches,
  safeBadge,
  TsdbError,
} from '../../netlify/functions/_shared/tsdb';
import { LEAGUES } from '../../src/lib/leagues';

const fx = (name: string): unknown => JSON.parse(readFileSync(new URL(`../fixtures/tsdb/${name}.json`, import.meta.url), 'utf8'));
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** Fake clock: sleep advances time, so tests run instantly. */
function clock(start = Date.parse('2026-12-12T15:00:00Z')) {
  let t = start;
  return { now: () => t, sleep: async (ms: number) => { t += ms; } };
}

/** Fake API: routes a TheSportsDB URL to a fixture. Records every URL. */
function fakeApi(routes: Record<string, unknown>) {
  const urls: string[] = [];
  const f = (async (input: RequestInfo | URL) => {
    const url = String(input);
    urls.push(url);
    const path = url.split('/123/')[1] ?? '';
    for (const [needle, body] of Object.entries(routes)) if (path.startsWith(needle)) return json(body);
    return json({ events: null });
  }) as typeof fetch;
  return { fetch: f, urls };
}

const FULL_ROUTES = () => ({
  'eventsnextleague.php?id=4328': fx('eventsnextleague-4328'),
  'eventsround.php?id=4328&r=15&s=2026-2027': fx('eventsround-4328-15'),
  'eventsround.php?id=4328&r=16&s=2026-2027': fx('eventsround-4328-16'),
  'eventsnextleague.php?id=4346': fx('eventsnextleague-4346-round0'),
  'eventsday.php?d=2026-12-12&l=4346': fx('eventsday-4346-2026-12-12'),
  'eventsnextleague.php?id=4562': fx('eventsnextleague-4562-round0'),
  'eventsday.php?d=2026-12-13&l=4562': fx('eventsday-4562-2026-12-13'),
  'eventsnext.php?id=136162': fx('eventsnext-136162-wcq'),
});

describe('normalizeEvent', () => {
  const [arsenal] = (fx('eventsnextleague-4328') as { events: unknown[] }).events;

  it('turns strTimestamp (UTC, no Z) into an ISO instant with Z and prefixes the id', () => {
    const row = normalizeEvent(arsenal)!;
    expect(row.id).toBe('tsdb:2494142');
    expect(row.kickoff_utc).toBe('2026-12-13T14:00:00.000Z');
    expect(row).toMatchObject({ source: 'thesportsdb', league_id: '4328', season: '2026-2027', round: 15, status: 'NS', postponed: false, stadium: 'Emirates Stadium' });
  });

  it('shows the known Arsenal match as Sun, Dec 13, 9:00 AM EST in Miami, and EDT in July', () => {
    const fmt = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(iso));
    expect(fmt(normalizeEvent(arsenal)!.kickoff_utc)).toMatch(/Sun, Dec 13, 9:00\sAM EST/);
    expect(fmt('2026-07-11T14:00:00.000Z')).toMatch(/10:00\sAM EDT/);
  });

  it('keeps only r2.thesportsdb.com https badges', () => {
    expect(safeBadge('https://r2.thesportsdb.com/images/media/team/badge/a.png')).toContain('r2.thesportsdb.com');
    expect(safeBadge('http://r2.thesportsdb.com/a.png')).toBeNull();
    expect(safeBadge('https://tracker.example.com/a.png')).toBeNull();
    expect(safeBadge('https://r2.thesportsdb.com.evil.com/a.png')).toBeNull();
    expect(safeBadge('javascript:alert(1)')).toBeNull();
    expect(safeBadge(null)).toBeNull();
    const chelsea = normalizeEvent((fx('eventsround-4328-15') as { events: unknown[] }).events[1])!;
    expect(chelsea.home_badge).not.toBeNull();
    expect(chelsea.away_badge).toBeNull(); // http tracker URL is dropped
  });

  it('flags postponed games and maps intRound 0 to null', () => {
    const events = (fx('eventsround-4328-15') as { events: unknown[] }).events;
    expect(normalizeEvent(events[2])!.postponed).toBe(true);
    const mls = normalizeEvent((fx('eventsnextleague-4346-round0') as { events: unknown[] }).events[0])!;
    expect(mls.round).toBeNull();
    expect(mls.kickoff_utc).toBe('2026-12-12T23:30:00.000Z');
  });

  it('skips incomplete rows and untracked leagues, and tolerates junk', () => {
    const events = (fx('eventsround-4328-15') as { events: unknown[] }).events;
    expect(normalizeEvent(events[3])).toBeNull(); // empty idEvent
    expect(normalizeEvent(events[4])).toBeNull(); // null timestamp
    expect(normalizeEvent({ ...(arsenal as object), idLeague: '4424' })).toBeNull();
    expect(normalizeEvent({ ...(arsenal as object), strTimestamp: 'garbage' })).toBeNull();
    expect(normalizeEvent(null)).toBeNull();
    expect(normalizeEvent('x')).toBeNull();
  });

  it('accepts extra leagues only when asked (team-based calls)', () => {
    const wcq = (fx('eventsnext-136162-wcq') as { events: unknown[] }).events[0];
    expect(normalizeEvent(wcq)).toBeNull();
    expect(normalizeEvent(wcq, { extraLeagueIds: new Set(['5515']) })!.league_id).toBe('5515');
  });

  it('cuts team, league and stadium strings to 200 chars', () => {
    const long = 'x'.repeat(500);
    const row = normalizeEvent({ ...(arsenal as object), strHomeTeam: long, strAwayTeam: long, strLeague: long, strVenue: long })!;
    expect([row.home_team, row.away_team, row.league_name, row.stadium].every((v) => v!.length === 200)).toBe(true);
  });

  it('handles null events and the results key', () => {
    expect(eventsOf(fx('events-null') as never)).toEqual([]);
    expect(eventsOf(null)).toEqual([]);
    expect(eventsOf(fx('eventslast-results') as never)).toHaveLength(1);
  });

  it('dedupes by id, last one wins', () => {
    const a = normalizeEvent(arsenal)!;
    const out = dedupeRows([a, { ...a, status: '1H' }]);
    expect(out).toHaveLength(1);
    expect(out[0]!.status).toBe('1H');
  });
});

describe('Eastern dates', () => {
  it('lists 7 consecutive Eastern dates, even across the November DST switch', () => {
    expect(nextEtDates(new Date('2026-12-12T15:00:00Z'), 7)).toEqual(['2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']);
    expect(nextEtDates(new Date('2026-10-31T16:00:00Z'), 3)).toEqual(['2026-10-31', '2026-11-01', '2026-11-02']);
    // 01:30 UTC on the 13th is still the evening of the 12th in Miami
    expect(nextEtDates(new Date('2026-12-13T01:30:00Z'), 1)).toEqual(['2026-12-12']);
  });
});

describe('paced client', () => {
  it('waits at least 2100 ms between calls (fake clock)', async () => {
    const c = clock();
    const api = fakeApi({});
    const client = createTsdbClient({ fetch: api.fetch, ...c });
    for (let i = 0; i < 5; i++) await client.call(`eventsnext.php?id=${i}`);
    const gaps = client.callLog.slice(1).map((l, i) => l.at - client.callLog[i]!.at);
    expect(gaps).toHaveLength(4);
    for (const g of gaps) expect(g).toBeGreaterThanOrEqual(MIN_GAP_MS);
    expect(MIN_GAP_MS).toBe(2100);
  });

  it('uses TSDB_KEY or defaults to 123, and never sends credentials', async () => {
    const api = fakeApi({});
    await createTsdbClient({ fetch: api.fetch, ...clock() }).call('eventsnext.php?id=1');
    await createTsdbClient({ fetch: api.fetch, ...clock(), key: 'abc' }).call('eventsnext.php?id=1');
    expect(api.urls[0]).toContain('/json/123/');
    expect(api.urls[1]).toContain('/json/abc/');
  });

  it('backs off 60 s on a 429 and retries once, then gives up', async () => {
    const c = clock();
    let n = 0;
    const f = (async () => (++n === 1 ? new Response('slow down', { status: 429 }) : json({ events: null }))) as typeof fetch;
    const client = createTsdbClient({ fetch: f, ...c });
    const t0 = c.now();
    await client.call('eventsnext.php?id=1');
    expect(c.now() - t0).toBeGreaterThanOrEqual(BACKOFF_429_MS);
    expect(n).toBe(2);

    const always429 = (async () => new Response('', { status: 429 })) as typeof fetch;
    await expect(createTsdbClient({ fetch: always429, ...clock() }).call('x.php')).rejects.toMatchObject({ kind: 'rate-limit' });
  });

  it('throws on non-JSON and HTTP errors', async () => {
    const html = (async () => new Response('<html>', { status: 200 })) as typeof fetch;
    await expect(createTsdbClient({ fetch: html, ...clock() }).call('x.php')).rejects.toMatchObject({ kind: 'non-json' });
    const boom = (async () => new Response('', { status: 500 })) as typeof fetch;
    await expect(createTsdbClient({ fetch: boom, ...clock() }).call('x.php')).rejects.toBeInstanceOf(TsdbError);
  });

  it('enforces the call budget', async () => {
    const client = createTsdbClient({ fetch: fakeApi({}).fetch, ...clock(), maxCalls: 3 });
    for (let i = 0; i < 3; i++) await client.call('x.php');
    await expect(client.call('x.php')).rejects.toMatchObject({ kind: 'budget' });
  });
});

describe('round strategy', () => {
  const today = new Date('2026-12-12T15:00:00Z');

  it('intRound > 0: eventsnextleague then eventsround N and N+1 with the returned strSeason', async () => {
    const api = fakeApi(FULL_ROUTES());
    const client = createTsdbClient({ fetch: api.fetch, ...clock() });
    const out = await fetchLeagueEvents(client, '4328', today);
    expect(out.mode).toBe('rounds');
    expect(client.callLog.map((l) => l.path)).toEqual([
      'eventsnextleague.php?id=4328',
      'eventsround.php?id=4328&r=15&s=2026-2027',
      'eventsround.php?id=4328&r=16&s=2026-2027',
    ]);
  });

  it('intRound = 0: falls back to eventsday for 7 Eastern dates, no eventsround', async () => {
    const api = fakeApi(FULL_ROUTES());
    const client = createTsdbClient({ fetch: api.fetch, ...clock() });
    const out = await fetchLeagueEvents(client, '4346', today);
    expect(out.mode).toBe('days');
    const paths = client.callLog.map((l) => l.path);
    expect(paths).toHaveLength(1 + 7);
    expect(paths[1]).toBe('eventsday.php?d=2026-12-12&l=4346');
    expect(paths[7]).toBe('eventsday.php?d=2026-12-18&l=4346');
    expect(paths.some((p) => p.startsWith('eventsround'))).toBe(false);
  });

  it('off-season (events null) stops after one call', async () => {
    const client = createTsdbClient({ fetch: fakeApi({}).fetch, ...clock() });
    const out = await fetchLeagueEvents(client, '4688', today);
    expect(out).toEqual({ events: [], mode: 'off-season' });
    expect(client.calls).toBe(1);
  });
});

describe('refreshMatches', () => {
  it('runs every league and team, normalizes, dedupes, paces and stays under 40 calls', async () => {
    const c = clock();
    const api = fakeApi(FULL_ROUTES());
    const result = await refreshMatches({ fetch: api.fetch, ...c });
    expect(result.errors).toEqual([]);
    expect(result.calls).toBeLessThanOrEqual(MAX_CALLS_PER_REFRESH);
    expect(api.urls).toHaveLength(result.calls);
    expect(result.leagues.map((l) => l.id)).toEqual(LEAGUES.map((l) => l.id));

    const ids = result.rows.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('tsdb:2494142'); // Arsenal, once even though next + round 15 both return it
    expect(ids).toContain('tsdb:2500101'); // Peru v Chile friendly via eventsday
    expect(ids).toContain('tsdb:2500200'); // Peru WCQ via eventsnext (extra league)
    expect(result.rows.every((r) => r.id.startsWith('tsdb:') && r.kickoff_utc.endsWith('Z'))).toBe(true);
    // paced: total time >= (calls - 1) * 2100 ms
    expect(c.now() - Date.parse('2026-12-12T15:00:00Z')).toBeGreaterThanOrEqual((result.calls - 1) * MIN_GAP_MS);
  });

  it('worst case (every league round-less) is cut off at 40 calls', async () => {
    const roundless = { events: [{ ...(fx('eventsnextleague-4346-round0') as { events: object[] }).events[0], idLeague: '4346' }] };
    const api: ReturnType<typeof fakeApi> = fakeApi({ 'eventsnextleague.php': roundless });
    const result = await refreshMatches({ fetch: api.fetch, ...clock() });
    expect(result.calls).toBe(MAX_CALLS_PER_REFRESH);
    expect(result.errors.some((e) => e.includes('budget'))).toBe(true);
  });

  it('a failing league is skipped, the rest still run, and a 429 stops the run', async () => {
    const routes = FULL_ROUTES();
    let failed = false;
    const f = (async (input: RequestInfo | URL) => {
      const path = String(input).split('/123/')[1]!;
      if (path.startsWith('eventsnextleague.php?id=4328') && !failed) { failed = true; return new Response('<html>', { status: 200 }); }
      for (const [needle, body] of Object.entries(routes)) if (path.startsWith(needle)) return json(body);
      return json({ events: null });
    }) as typeof fetch;
    const r = await refreshMatches({ fetch: f, ...clock() });
    expect(r.errors[0]).toContain('league 4328');
    expect(r.leagues[0]!.mode).toBe('error');
    expect(r.rows.some((x) => x.league_id === '4346')).toBe(true);

    const rl = await refreshMatches({ fetch: (async () => new Response('', { status: 429 })) as typeof fetch, ...clock() });
    expect(rl.rows).toEqual([]);
    expect(rl.calls).toBe(2); // first call + one retry, then stop
  });
});
