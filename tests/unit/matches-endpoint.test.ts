import { describe, expect, it, vi } from 'vitest';
import { handleMatches, parseQuery, publicKeyFromEnv, type MatchRecord, type MatchesDeps } from '../../netlify/functions/matches.mts';
import { handleRefresh, secretMatches } from '../../netlify/functions/refresh-matches-background.mts';
import { triggerRefresh } from '../../netlify/functions/refresh-matches.mts';
import { internalJobSecret } from '../../netlify/functions/_shared/internal-secret';

const NOW = Date.parse('2026-12-12T15:00:00Z');
const row = (o: Partial<MatchRecord> = {}): MatchRecord => ({
  id: 'tsdb:1', league_id: '4328', league_name: 'English Premier League', home_team: 'Arsenal', away_team: 'Bournemouth',
  home_badge: null, away_badge: null, kickoff_utc: '2026-12-13T14:00:00+00:00', status: 'NS', postponed: false, source: 'thesportsdb',
  updated_at: '2026-12-12T12:00:00+00:00', ...o,
});
const deps = (rows: MatchRecord[] = [row()]) => {
  const load = vi.fn(async () => rows);
  return { d: { now: () => NOW, load } as MatchesDeps, load };
};
const get = (qs = '', init: RequestInit = {}) => new Request(`https://watchparty.test/api/matches${qs}`, init);

describe('GET /api/matches', () => {
  it('parses only from/days/league with safe defaults (D21)', () => {
    const q = (s: string) => parseQuery(new URL(`https://x.test/api/matches${s}`));
    expect(q('')).toEqual({ days: 10, league: null });
    expect(q('?days=3&league=4328')).toEqual({ days: 3, league: '4328' });
    expect(q('?days=0')).toEqual({ days: 10, league: null });
    expect(q('?days=15')).toEqual({ days: 10, league: null });
    expect(q('?days=14')).toMatchObject({ days: 14 });
    expect(q('?days=abc&league=9999')).toEqual({ days: 10, league: null });
    expect(q('?days=-1&league=4328%27--')).toEqual({ days: 10, league: null });
    expect(q('?from=2020-01-01&cachebust=1&x=y')).toEqual({ days: 10, league: null });
  });

  it('queries kickoff >= now - 2 h within days, and passes the league filter', async () => {
    const { d, load } = deps();
    await handleMatches(get('?days=3&league=4346&junk=1'), d);
    expect(load).toHaveBeenCalledWith({
      sinceIso: '2026-12-12T13:00:00.000Z',
      untilIso: '2026-12-15T15:00:00.000Z',
      league: '4346',
    });
  });

  it('responds { matches, updated_at } with ISO-Z kickoff and the D21 cache headers', async () => {
    const res = await handleMatches(get(), deps().d);
    expect(res.status).toBe(200);
    expect(res.headers.get('netlify-cdn-cache-control')).toBe('public, durable, max-age=300, stale-while-revalidate=3600');
    expect(res.headers.get('netlify-vary')).toBe('query=from|days|league');
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    const body = await res.json();
    expect(body.matches).toHaveLength(1);
    expect(body.matches[0].kickoff_utc).toBe('2026-12-13T14:00:00.000Z');
    expect(body.matches[0]).not.toHaveProperty('updated_at');
    expect(body.updated_at).toBe('2026-12-12T12:00:00.000Z');
  });

  it('returns an empty list with updated_at = now when there are no rows', async () => {
    const body = await (await handleMatches(get(), deps([]).d)).json();
    expect(body).toEqual({ matches: [], updated_at: '2026-12-12T15:00:00.000Z' });
  });

  it('ignores Authorization (same answer, no per-user caching) and never caches errors', async () => {
    const a = await (await handleMatches(get(), deps().d)).text();
    const b = await (await handleMatches(get('', { headers: { authorization: 'Bearer secret-token' } }), deps().d)).text();
    expect(b).toBe(a);

    const bad: MatchesDeps = { now: () => NOW, load: async () => { throw new Error('db down'); } };
    const res = await handleMatches(get(), bad);
    expect(res.status).toBe(502);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('netlify-cdn-cache-control')).toBeNull();
    expect(await res.text()).not.toContain('db down');
  });

  it('uses only the publishable key, never the service role (security review, wave 1)', () => {
    const jwt = (role: string) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.sig`;
    expect(publicKeyFromEnv({ SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc' })).toBe('sb_publishable_abc');
    expect(publicKeyFromEnv({ SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_x' })).toBeNull();
    expect(publicKeyFromEnv({ SUPABASE_PUBLISHABLE_KEY: 'sb_secret_x' })).toBeNull();
    expect(publicKeyFromEnv({ SUPABASE_PUBLISHABLE_KEY: jwt('service_role') })).toBeNull();
    expect(publicKeyFromEnv({ SUPABASE_PUBLISHABLE_KEY: jwt('anon') })).toBe(jwt('anon'));
    expect(publicKeyFromEnv({ SUPABASE_PUBLISHABLE_KEY: '  ' })).toBeNull();
  });

  it('rejects non-GET methods', async () => {
    const res = await handleMatches(get('', { method: 'POST' }), deps().d);
    expect(res.status).toBe(405);
  });
});

describe('refresh-matches-background auth', () => {
  const run = () => vi.fn(async () => ({ rows: [], calls: 0, errors: [], leagues: [] }));
  const save = () => vi.fn(async () => {});
  const post = (headers: Record<string, string> = {}) =>
    new Request('https://watchparty.test/.netlify/functions/refresh-matches-background', { method: 'POST', headers });

  it('401 without, with a wrong, or when no secret is configured, and never runs', async () => {
    for (const [hdr, secret] of [[{}, 's3cret'], [{ 'x-internal-secret': 'nope' }, 's3cret'], [{ 'x-internal-secret': 'x' }, undefined], [{ 'x-internal-secret': '' }, '']] as const) {
      const r = run();
      const res = await handleRefresh(post({ ...hdr }), { secret, run: r, save: save() });
      expect(res.status).toBe(401);
      expect(r).not.toHaveBeenCalled();
    }
  });

  it('runs with the right secret and upserts only tsdb rows', async () => {
    const s = save();
    const base = { source: 'thesportsdb' as const, league_id: '4328', league_name: 'x', season: null, round: null, home_team: 'a', away_team: 'b', home_badge: null, away_badge: null, kickoff_utc: '2026-12-13T14:00:00.000Z', status: 'NS', postponed: false, stadium: null };
    const r = vi.fn(async () => ({ rows: [{ ...base, id: 'tsdb:1' }, { ...base, id: 'manual-abc' }], calls: 3, errors: [], leagues: [] }));
    const res = await handleRefresh(post({ 'x-internal-secret': 's3cret' }), { secret: 's3cret', run: r, save: s });
    expect(res.status).toBe(200);
    expect(s).toHaveBeenCalledTimes(1);
    expect((s.mock.calls[0] as unknown as [{ id: string }[]])[0].map((x) => x.id)).toEqual(['tsdb:1']);
  });

  it('skips with 200 {skipped:"cooldown"} when the newest tsdb row is under 30 min old', async () => {
    const now = Date.parse('2026-12-12T15:00:00Z');
    const hdr = { 'x-internal-secret': 's3cret' };
    const r = run();
    const res = await handleRefresh(post(hdr), { secret: 's3cret', run: r, save: save(), now: () => now, newestUpdate: async () => now - 10 * 60_000 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ skipped: 'cooldown' });
    expect(r).not.toHaveBeenCalled();
    const r2 = run();
    await handleRefresh(post(hdr), { secret: 's3cret', run: r2, save: save(), now: () => now, newestUpdate: async () => now - 31 * 60_000 });
    expect(r2).toHaveBeenCalledTimes(1);
  });

  it('compares secrets without throwing on different lengths', () => {
    expect(secretMatches('a', 'abcdef')).toBe(false);
    expect(secretMatches('abcdef', 'abcdef')).toBe(true);
    expect(secretMatches(null, 'abcdef')).toBe(false);
  });
});

describe('refresh-matches (scheduled trigger)', () => {
  it('POSTs to the background function with the secret header', async () => {
    const f = vi.fn(async () => new Response(null, { status: 202 }));
    const out = await triggerRefresh({ siteUrl: 'https://watchparty.test', secret: 's3cret', fetch: f as unknown as typeof fetch });
    expect(out.ok).toBe(true);
    const [url, init] = f.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe('https://watchparty.test/.netlify/functions/refresh-matches-background');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['x-internal-secret']).toBe('s3cret');
  });

  it('does nothing without a secret or site URL', async () => {
    const f = vi.fn();
    expect((await triggerRefresh({ siteUrl: 'https://x.test', secret: undefined, fetch: f as never })).ok).toBe(false);
    expect((await triggerRefresh({ siteUrl: undefined, secret: 's', fetch: f as never })).ok).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
});

describe('internal job secret', () => {
  it('uses INTERNAL_JOB_SECRET when set', () => {
    expect(internalJobSecret({ INTERNAL_JOB_SECRET: 'abc', SUPABASE_SERVICE_ROLE_KEY: 'k' })).toEqual({ secret: 'abc', source: 'env' });
  });

  it('derives a stable secret from the service key when INTERNAL_JOB_SECRET is missing or blank', () => {
    const a = internalJobSecret({ SUPABASE_SERVICE_ROLE_KEY: 'service-key' });
    const b = internalJobSecret({ INTERNAL_JOB_SECRET: '  ', SUPABASE_SERVICE_ROLE_KEY: 'service-key' });
    expect(a.source).toBe('derived');
    expect(a.secret).toBe(b.secret);
    expect(a.secret).toMatch(/^[0-9a-f]{64}$/);
    expect(a.secret).not.toContain('service-key');
    expect(internalJobSecret({ SUPABASE_SERVICE_ROLE_KEY: 'other-key' }).secret).not.toBe(a.secret);
  });

  it('fails closed with neither variable', () => {
    expect(internalJobSecret({})).toEqual({ secret: undefined, source: 'missing' });
  });

  it('the trigger and the background function agree on the derived secret', async () => {
    const { secret } = internalJobSecret({ SUPABASE_SERVICE_ROLE_KEY: 'service-key' });
    let seen: Request | undefined;
    const f = vi.fn(async (url: URL, init: RequestInit) => {
      seen = new Request(url, init);
      return new Response(null, { status: 202 });
    });
    expect((await triggerRefresh({ siteUrl: 'https://watchparty.test', secret, fetch: f as unknown as typeof fetch })).ok).toBe(true);
    const run = vi.fn(async () => ({ rows: [], calls: 0, errors: [], leagues: [] }));
    const res = await handleRefresh(seen!, { secret, run: run as never, save: vi.fn(async () => {}) });
    expect(res.status).toBe(200);
    expect(run).toHaveBeenCalledOnce();
  });
});
