// Shared mocks for the e2e specs. Nothing here touches the real network (D7): every call is answered by page.route.
import type { BrowserContext, Page, Route } from '@playwright/test';

export const SUPABASE = 'https://wbxrygcggbojpjcemgiy.supabase.co';
export const AUTH_KEY = 'sb-wbxrygcggbojpjcemgiy-auth-token';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};

export const MATCHES = [
  match('m-epl-1', '4328', 'English Premier League', 'Arsenal', 'Bournemouth', '2026-12-13T14:00:00.000Z'),
  match('m-ucl-1', '4480', 'UEFA Champions League', 'Real Madrid', 'Inter', '2026-12-15T20:00:00.000Z'),
  match('m-l1-1', '4688', 'Peruvian Primera Division', 'Alianza Lima', 'Universitario', '2026-12-14T00:30:00.000Z'),
];

function match(id: string, league_id: string, league_name: string, home_team: string, away_team: string, kickoff_utc: string) {
  return { id, league_id, league_name, home_team, away_team, home_badge: null, away_badge: null, kickoff_utc, status: 'NS', postponed: false, source: 'thesportsdb' };
}

// Server order: Featured first, then by name. The client re-sorts by distance only after a Near me tap (D25).
// v2 has no coordinates on purpose (listed last when sorting by distance).
export const VENUES = [
  { venue_id: 'v1', name: 'La Cancha Social (Demo)', address: '123 Brickell Ave', city: 'Miami', phone: '305-555-0100', website: 'https://cancha.example/', is_demo: true, featured: true, sound_on: true, special: '2x1 pitchers during the match', notes: null, latitude: 25.7617, longitude: -80.1918 },
  { venue_id: 'v2', name: 'Calle Ocho Pub (Demo)', address: '8 SW 8th St', city: 'Miami', phone: null, website: null, is_demo: true, featured: false, sound_on: false, special: null, notes: null, latitude: null, longitude: null },
  { venue_id: 'v3', name: 'Las Olas Taproom (Demo)', address: '500 E Las Olas Blvd', city: 'Fort Lauderdale', phone: null, website: null, is_demo: true, featured: false, sound_on: true, special: null, notes: null, latitude: 26.119, longitude: -80.1437 },
];

export function fakeJwt(sub: string, method: 'oauth' | 'password'): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 24 * 3600;
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, role: 'authenticated', aud: 'authenticated', exp, amr: [{ method, timestamp: 1 }] })}.fake-signature`;
}

export interface Persona {
  id: string;
  role: 'fan' | 'owner' | 'admin';
  method: 'oauth' | 'password';
}
export const FAN: Persona = { id: '00000000-0000-4000-8000-000000000001', role: 'fan', method: 'password' };
export const OWNER: Persona = { id: '00000000-0000-4000-8000-000000000002', role: 'owner', method: 'password' };
export const ADMIN_PASSWORD: Persona = { id: '00000000-0000-4000-8000-000000000003', role: 'admin', method: 'password' };
export const ADMIN_GOOGLE: Persona = { ...ADMIN_PASSWORD, method: 'oauth' };

const json = (route: Route, body: unknown, status = 200, extra: Record<string, string> = {}) =>
  route.fulfill({ status, contentType: 'application/json', headers: { ...CORS, ...extra }, body: JSON.stringify(body) });

/** Seed supabase-js's persisted session before any page script runs. */
export async function signInAs(context: BrowserContext, p: Persona): Promise<void> {
  const access_token = fakeJwt(p.id, p.method);
  const session = {
    access_token,
    refresh_token: 'fake-refresh',
    token_type: 'bearer',
    expires_in: 86400,
    expires_at: Math.floor(Date.now() / 1000) + 86400,
    user: { id: p.id, aud: 'authenticated', role: 'authenticated', email: 'person@example.test', app_metadata: { provider: p.method === 'oauth' ? 'google' : 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
  };
  await context.addInitScript(([k, v]) => localStorage.setItem(k as string, v as string), [AUTH_KEY, JSON.stringify(session)]);
}

export interface MockOptions {
  persona?: Persona;
  /** Rows returned for `from('venues')` (owner: the owner's own venue; admin: all venues). */
  venueRows?: unknown[];
  agentList?: unknown;
}

export interface Counters {
  matches: number;
  agentChat: number;
  agentApprove: number;
  unexpected: string[];
}

/** Answers every network call the app can make. Anything else is recorded in `unexpected` and aborted. */
export async function mockNetwork(context: BrowserContext, opts: MockOptions = {}): Promise<Counters> {
  const c: Counters = { matches: 0, agentChat: 0, agentApprove: 0, unexpected: [] };
  const base = new URL('http://127.0.0.1:4173');

  await context.route(`${SUPABASE}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const path = url.pathname;
    if (path === '/auth/v1/user' && opts.persona) {
      const p = opts.persona;
      return json(route, { id: p.id, aud: 'authenticated', role: 'authenticated', email: 'person@example.test', app_metadata: {}, user_metadata: {} });
    }
    if (path.startsWith('/auth/v1/')) return json(route, { error: 'mocked', message: 'mocked' }, 400);
    if (path === '/rest/v1/rpc/venue_cities') return json(route, [{ city: 'Fort Lauderdale' }, { city: 'Miami' }]);
    if (path === '/rest/v1/rpc/venues_for_match') {
      const body = (req.postDataJSON() ?? {}) as { p_city?: string | null };
      return json(route, VENUES.filter((v) => !body.p_city || v.city === body.p_city));
    }
    const single = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object');
    if (path === '/rest/v1/profiles') {
      const p = opts.persona;
      if (!p) return json(route, []);
      const row = { role: p.role, display_name: 'Test Person' };
      return json(route, single ? row : [row]);
    }
    if (path === '/rest/v1/venues') return json(route, opts.venueRows ?? []);
    if (path === '/rest/v1/venue_matches') return json(route, []);
    if (path === '/rest/v1/matches') return json(route, single ? null : []);
    c.unexpected.push(`${req.method()} ${url.pathname}`);
    return route.abort();
  });

  await context.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== base.origin) return route.fallback();
    if (url.pathname === '/api/matches') {
      c.matches++;
      return json(route, { matches: MATCHES, updated_at: '2026-12-13T13:12:00.000Z' });
    }
    if (url.pathname === '/api/agent-list') return json(route, opts.agentList ?? agentList());
    if (url.pathname === '/api/agent-chat') {
      c.agentChat++;
      return json(route, { error: 'agent_console_disabled' }, 503);
    }
    if (url.pathname === '/api/agent-approve') {
      c.agentApprove++;
      return json(route, { error: 'agent_console_disabled' }, 503);
    }
    c.unexpected.push(`${route.request().method()} ${url.pathname}`);
    return route.abort();
  });

  // Team badges and anything else external must never leave the sandbox.
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)(?!wbxrygcggbojpjcemgiy)/, (route) => {
    c.unexpected.push(`external ${route.request().url()}`);
    return route.abort();
  });
  return c;
}

const SKILLS = ['watchparty-project-context', 'quality-gates-testing', 'security-guardrails'];
export function agentList(over: { features?: { chat: boolean; approve: boolean }; deploys?: unknown } = {}) {
  return {
    agents: Array.from({ length: 14 }, (_, i) => ({
      id: `agent-${i + 1}`,
      name: `Agent Name ${i + 1}`,
      role: `role-${i + 1}`,
      model: ['opus', 'sonnet', 'haiku'][i % 3],
      description: `Does job number ${i + 1}.`,
      personality: `Personality sentence ${i + 1}.`,
      skills: SKILLS,
    })),
    features: over.features ?? { chat: false, approve: false },
    deploys: over.deploys ?? { used: 3, limit: 10, stop_at: 8, source: 'approvals', credits_over_80: false },
  };
}

export async function gotoReady(page: Page, path: string) {
  await page.goto(path);
  await page.locator('h1').first().waitFor();
}
