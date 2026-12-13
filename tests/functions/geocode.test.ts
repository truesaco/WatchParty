// POST /api/geocode (D25) with a fake supabase-js and a mocked fetch. No real network, never Nominatim.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeDb, req, token } from './fakes';

const holder = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => holder.client }));

import { resetAuthClientForTests } from '../../netlify/functions/_shared/auth';
import geocode, { resetGeocodeForTests } from '../../netlify/functions/geocode.mts';

let tokens: { owner: string; admin: string; fan: string; ghost: string };
let fetchMock: ReturnType<typeof vi.fn>;
const HIT = [{ lat: '25.7617', lon: '-80.1918', display_name: 'secret place' }];
const body = { address: '123 Brickell Ave', city: 'Miami' };
const ok = (data: unknown) => new Response(JSON.stringify(data), { status: 200 });

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const db = makeDb();
  tokens = { owner: token(['password'], 'o'), admin: token(['oauth'], 'a'), fan: token(['password'], 'f'), ghost: token(['password'], 'g') };
  db.state.users.set(tokens.owner, { id: '00000000-0000-4000-8000-0000000000a1', role: 'owner', identities: [] });
  db.state.users.set(tokens.admin, { id: '00000000-0000-4000-8000-0000000000a2', role: 'admin', identities: [] });
  db.state.users.set(tokens.fan, { id: '00000000-0000-4000-8000-0000000000a3', role: 'fan', identities: [] });
  db.state.users.set(tokens.ghost, { id: '00000000-0000-4000-8000-0000000000a4', role: null, identities: [] });
  holder.client = db.client;
  resetAuthClientForTests();
  resetGeocodeForTests();
  vi.stubEnv('SUPABASE_URL', 'https://fixture-project.supabase.co');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'fixture-service-key');
  vi.stubEnv('URL', 'https://watchparty.example');
  fetchMock = vi.fn(async () => ok(HIT));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('geocode auth', () => {
  it('401 without a valid token or profile, 403 for a fan, always no-store, never calls upstream', async () => {
    for (const [t, status] of [[undefined, 401], ['not-a-real-but-long-enough-token', 401], [tokens.ghost, 401], [tokens.fan, 403]] as const) {
      const res = await geocode(req('/api/geocode', { token: t, body }));
      expect(res.status).toBe(status);
      expect(res.headers.get('cache-control')).toBe('no-store');
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('owner and admin are allowed', async () => {
    for (const t of [tokens.owner, tokens.admin]) {
      const res = await geocode(req('/api/geocode', { token: t, body }));
      expect(res.status).toBe(200);
    }
  });
});

describe('geocode input', () => {
  it('405 for GET', async () => {
    const res = await geocode(req('/api/geocode', { token: tokens.owner, method: 'GET' }));
    expect(res.status).toBe(405);
  });
  it('400 for bad JSON, wrong types, empty, too long, control characters or an oversized body', async () => {
    const bad: unknown[] = [
      '{not json',
      {},
      { address: 5, city: 'Miami' },
      { address: '  ', city: 'Miami' },
      { address: 'x'.repeat(201), city: 'Miami' },
      { address: '123 Main St', city: 'y'.repeat(81) },
      { address: '123 Main\u0000St', city: 'Miami' },
      { address: '123 Main St', city: 'Miami', pad: 'z'.repeat(2000) },
    ];
    for (const b of bad) {
      const res = await geocode(req('/api/geocode', { token: tokens.owner, body: b }));
      expect(res.status, JSON.stringify(b).slice(0, 40)).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('geocode upstream call', () => {
  it('sends the Nominatim URL and a PII-free User-Agent, and returns coordinates with attribution', async () => {
    const res = await geocode(req('/api/geocode', { token: tokens.owner, body }));
    expect(await res.json()).toEqual({ found: true, lat: 25.7617, lng: -80.1918, attribution: '© OpenStreetMap contributors' });
    expect(res.headers.get('cache-control')).toBe('no-store');
    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(url.origin + url.pathname).toBe('https://nominatim.openstreetmap.org/search');
    expect(Object.fromEntries(url.searchParams)).toEqual({ format: 'jsonv2', limit: '1', countrycodes: 'us', q: '123 Brickell Ave, Miami, FL' });
    const headers = init.headers as Record<string, string>;
    expect(headers['user-agent']).toBe('WatchParty/1.0 (+https://watchparty.example)');
    expect(headers['user-agent']).not.toMatch(/@/);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
  it('found:false when there is no result or an unusable one', async () => {
    for (const data of [[], [{ lat: 'x', lon: 'y' }], { not: 'an array' }]) {
      resetGeocodeForTests();
      fetchMock.mockResolvedValueOnce(ok(data));
      const res = await geocode(req('/api/geocode', { token: tokens.owner, body }));
      expect(await res.json()).toEqual({ found: false });
    }
  });
  it('502 on upstream status, network error or bad JSON, with a generic body', async () => {
    fetchMock.mockResolvedValueOnce(new Response('busy', { status: 429 }));
    fetchMock.mockRejectedValueOnce(new Error('boom 123 Brickell Ave'));
    fetchMock.mockResolvedValueOnce(new Response('<html>', { status: 200 }));
    for (let i = 0; i < 3; i++) {
      resetGeocodeForTests();
      const res = await geocode(req('/api/geocode', { token: tokens.owner, body }));
      expect(res.status).toBe(502);
      expect(await res.json()).toEqual({ error: 'upstream_error' });
    }
  });
  it('never logs the address', async () => {
    const spies = (['log', 'info', 'warn', 'error'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    fetchMock.mockRejectedValueOnce(new Error('123 Brickell Ave'));
    await geocode(req('/api/geocode', { token: tokens.owner, body }));
    for (const s of spies) expect(JSON.stringify(s.mock.calls)).not.toContain('Brickell');
    spies.forEach((s) => s.mockRestore());
  });
  it('spaces upstream calls at least 1 second apart', async () => {
    const stamps: number[] = [];
    fetchMock.mockImplementation(async () => (stamps.push(Date.now()), ok(HIT)));
    const calls = [1, 2, 3].map(() => geocode(req('/api/geocode', { token: tokens.owner, body })));
    await vi.advanceTimersByTimeAsync(5000);
    await Promise.all(calls);
    expect(stamps).toHaveLength(3);
    expect(stamps[1] - stamps[0]).toBeGreaterThanOrEqual(1000);
    expect(stamps[2] - stamps[1]).toBeGreaterThanOrEqual(1000);
  });
  it('429 after 20 calls per user per hour', async () => {
    let last = 200;
    for (let i = 0; i < 21; i++) {
      const p = geocode(req('/api/geocode', { token: tokens.owner, body }));
      await vi.advanceTimersByTimeAsync(1200);
      last = (await p).status;
    }
    expect(last).toBe(429);
  });
});
