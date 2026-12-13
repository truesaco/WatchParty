import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// supabase-js is mocked: no live project, no network (D17, D23).
const mocks = vi.hoisted(() => {
  const upsert = vi.fn(async (..._args: unknown[]) => ({ error: null as { code?: string } | null }));
  const from = vi.fn(() => ({ upsert }));
  const createClient = vi.fn(() => ({ from }));
  return { upsert, from, createClient };
});
vi.mock('@supabase/supabase-js', () => ({ createClient: mocks.createClient }));

import { handleDeploySucceeded, readDeployEvent } from '../../netlify/functions/deploy-succeeded.mts';

// Fixture: a Netlify deploy object as the event body. Values are placeholders.
const SITE_ID = 'site-0000-test';
const fixture = (over: Record<string, unknown> = {}) => ({
  id: '65a1b2c3d4e5f60001a2b3c4',
  site_id: SITE_ID,
  context: 'production',
  commit_ref: 'abc1234def5678',
  branch: 'main',
  state: 'ready',
  deploy_ssl_url: 'https://fixture-deploy.example.test',
  ...over,
});
const req = (body: unknown) =>
  new Request('https://example.test/.netlify/functions/deploy-succeeded', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const env = { SITE_ID, SUPABASE_URL: 'https://fixture-project.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fixture-service-key' };

beforeEach(() => {
  mocks.upsert.mockClear();
  mocks.from.mockClear();
  mocks.createClient.mockClear();
  mocks.upsert.mockImplementation(async () => ({ error: null }));
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('deploy-succeeded (D16, D24)', () => {
  it('a production deploy of this site inserts one deploy_log row', async () => {
    const res = await handleDeploySucceeded(req(fixture()), env);
    expect(res.status).toBe(200);
    expect(mocks.createClient).toHaveBeenCalledWith(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, expect.anything());
    expect(mocks.from).toHaveBeenCalledWith('deploy_log');
    expect(mocks.upsert).toHaveBeenCalledTimes(1);
    expect(mocks.upsert).toHaveBeenCalledWith(
      { deploy_id: '65a1b2c3d4e5f60001a2b3c4', commit_ref: 'abc1234def5678', context: 'production' },
      { onConflict: 'deploy_id', ignoreDuplicates: true },
    );
  });

  it('a non-production context is ignored (deploy preview and branch deploy)', async () => {
    for (const context of ['deploy-preview', 'branch-deploy', 'dev']) {
      const res = await handleDeploySucceeded(req(fixture({ context })), env);
      expect(res.status).toBe(200);
    }
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('a site_id that does not match SITE_ID is ignored', async () => {
    const res = await handleDeploySucceeded(req(fixture({ site_id: 'some-other-site' })), env);
    expect(res.status).toBe(200);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('an unset SITE_ID fails closed: nothing is inserted', async () => {
    const { SITE_ID: _unused, ...noSite } = env;
    void _unused;
    await handleDeploySucceeded(req(fixture()), noSite);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('a duplicate event is harmless: the same deploy ID is sent with DO NOTHING semantics', async () => {
    await handleDeploySucceeded(req(fixture()), env);
    await handleDeploySucceeded(req(fixture()), env);
    expect(mocks.upsert).toHaveBeenCalledTimes(2);
    for (const call of mocks.upsert.mock.calls) {
      expect(call[1]).toEqual({ onConflict: 'deploy_id', ignoreDuplicates: true });
    }
    // A unique-violation from the database is also answered 200, with no throw.
    mocks.upsert.mockImplementationOnce(async () => ({ error: { code: '23505' } }));
    const res = await handleDeploySucceeded(req(fixture()), env);
    expect(res.status).toBe(200);
  });

  it('a database error still answers 200 with a generic body and does not echo the error', async () => {
    mocks.upsert.mockImplementationOnce(async () => ({ error: { code: '42501' } }));
    const res = await handleDeploySucceeded(req(fixture()), env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('bad input (not JSON, no usable deploy ID) is answered 200 and inserts nothing', async () => {
    expect((await handleDeploySucceeded(req('{not json'), env)).status).toBe(200);
    expect((await handleDeploySucceeded(req(fixture({ id: '../../etc' })), env)).status).toBe(200);
    expect((await handleDeploySucceeded(req({}), env)).status).toBe(200);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('never logs the payload in full', async () => {
    const logs: string[] = [];
    for (const m of ['log', 'warn', 'error'] as const) {
      vi.spyOn(console, m).mockImplementation((...args: unknown[]) => {
        logs.push(args.map(String).join(' '));
      });
    }
    await handleDeploySucceeded(req(fixture()), env);
    await handleDeploySucceeded(req(fixture({ site_id: 'other-site' })), env);
    await handleDeploySucceeded(req(fixture({ context: 'branch-deploy' })), env);
    expect(logs.length).toBeGreaterThan(0);
    for (const line of logs) {
      expect(line).not.toContain('fixture-deploy.example.test');
      expect(line).not.toContain('abc1234def5678');
      expect(line).not.toContain(SITE_ID);
      expect(line).not.toContain('other-site');
    }
  });

  it('readDeployEvent accepts the body directly or wrapped in payload', () => {
    expect(readDeployEvent(fixture())?.deployId).toBe('65a1b2c3d4e5f60001a2b3c4');
    expect(readDeployEvent({ event: 'deploy-succeeded', payload: fixture() })?.context).toBe('production');
    expect(readDeployEvent({ deploy_id: 'abc-123', context: 'production' })?.deployId).toBe('abc-123');
    expect(readDeployEvent(null)).toBeNull();
    expect(readDeployEvent({ id: 'x'.repeat(65) })).toBeNull();
  });
});
