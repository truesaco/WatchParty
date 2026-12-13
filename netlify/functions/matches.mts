// GET /api/matches?from=now&days=10&league=4328  (public, CDN-cached; D13, D21)
// Reads only `from`, `days` and `league`; every other parameter (and the Authorization header) is ignored.
// Key choice: RLS "matches: public read" (migration 20261212000000) lets anon read matches, so this public
// endpoint uses ONLY the publishable key (least privilege). It never reads the service-role key: without
// SUPABASE_PUBLISHABLE_KEY it fails closed with 500 (security review, wave 1).
// Reads env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY (Functions scope, not secret).
import type { Config } from '@netlify/functions';
import { createClient } from '@supabase/supabase-js';
import { isLeagueId } from '../../src/lib/leagues';

// Served at /api/matches by the /api/* rewrite in netlify.toml (a custom config.path was shadowed by the SPA rule).
export const config: Config = {};

export const DEFAULT_DAYS = 10;
export const MAX_DAYS = 14;
const GRACE_MS = 2 * 3600_000; // keep matches that started up to 2 h ago
const COLUMNS = 'id,league_id,league_name,home_team,away_team,home_badge,away_badge,kickoff_utc,status,postponed,source,updated_at';

export interface MatchesQuery {
  days: number;
  league: string | null;
}

/** D21: `from` must be `now` (anything else -> now), `days` an integer 1-14 (else 10), `league` a configured id (else all). */
export function parseQuery(url: URL): MatchesQuery {
  const rawDays = url.searchParams.get('days');
  const days = rawDays !== null && /^\d{1,3}$/.test(rawDays) ? Number(rawDays) : NaN;
  const league = url.searchParams.get('league');
  return {
    days: days >= 1 && days <= MAX_DAYS ? days : DEFAULT_DAYS,
    league: isLeagueId(league) ? league : null,
  };
}

export interface MatchRecord {
  id: string;
  league_id: string | null;
  league_name: string;
  home_team: string;
  away_team: string;
  home_badge: string | null;
  away_badge: string | null;
  kickoff_utc: string;
  status: string;
  postponed: boolean;
  source: string;
  updated_at?: string;
}

export interface MatchesDeps {
  now: () => number;
  /** Returns upcoming rows, or throws. */
  load: (q: { sinceIso: string; untilIso: string; league: string | null }) => Promise<MatchRecord[]>;
}

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' };

export async function handleMatches(req: Request, deps: MatchesDeps): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response(JSON.stringify({ error: 'method_not_allowed' }), {
      status: 405,
      headers: { ...JSON_HEADERS, allow: 'GET, HEAD', 'cache-control': 'no-store' },
    });
  }
  const q = parseQuery(new URL(req.url));
  const now = deps.now();
  let rows: MatchRecord[];
  try {
    rows = await deps.load({
      sinceIso: new Date(now - GRACE_MS).toISOString(),
      untilIso: new Date(now + q.days * 86_400_000).toISOString(),
      league: q.league,
    });
  } catch {
    return new Response(JSON.stringify({ error: 'matches_unavailable' }), {
      status: 502,
      headers: { ...JSON_HEADERS, 'cache-control': 'no-store' },
    });
  }

  let latest = 0;
  const matches = rows.map(({ updated_at, kickoff_utc, ...rest }) => {
    const t = updated_at ? Date.parse(updated_at) : NaN;
    if (t > latest) latest = t;
    return { ...rest, kickoff_utc: new Date(kickoff_utc).toISOString() };
  });
  const body = JSON.stringify({ matches, updated_at: new Date(latest || now).toISOString() });
  return new Response(req.method === 'HEAD' ? null : body, {
    status: 200,
    headers: {
      ...JSON_HEADERS,
      'netlify-cdn-cache-control': 'public, durable, max-age=300, stale-while-revalidate=3600',
      'netlify-vary': 'query=from|days|league',
      'cache-control': 'public, max-age=60',
    },
  });
}

/** The publishable key for this public endpoint, or null. Refuses anything secret-shaped (fail closed). */
export function publicKeyFromEnv(env: Record<string, string | undefined>): string | null {
  const key = env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!key || key.startsWith('sb_secret_')) return null;
  if (key.startsWith('eyJ')) {
    try {
      const role = JSON.parse(Buffer.from(key.split('.')[1] ?? '', 'base64url').toString('utf8')).role;
      if (role !== 'anon') return null;
    } catch {
      return null;
    }
  }
  return key;
}

function realDeps(): MatchesDeps | null {
  const url = process.env.SUPABASE_URL;
  const key = publicKeyFromEnv(process.env);
  if (!url || !key) return null;
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return {
    now: () => Date.now(),
    load: async ({ sinceIso, untilIso, league }) => {
      let query = db.from('matches').select(COLUMNS).gte('kickoff_utc', sinceIso).lt('kickoff_utc', untilIso);
      if (league) query = query.eq('league_id', league);
      const { data, error } = await query.order('kickoff_utc', { ascending: true }).limit(500);
      if (error) throw new Error(error.message);
      return (data ?? []) as MatchRecord[];
    },
  };
}

export default async (req: Request): Promise<Response> => {
  const deps = realDeps();
  if (!deps) {
    return new Response(JSON.stringify({ error: 'matches_unavailable' }), {
      status: 500,
      headers: { ...JSON_HEADERS, 'cache-control': 'no-store' },
    });
  }
  return handleMatches(req, deps);
};
