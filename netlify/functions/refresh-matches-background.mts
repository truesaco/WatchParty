// Background function (15 min limit; the client gets 202 and no body). Called only by `refresh-matches`
// with `x-internal-secret`. The only place that talks to TheSportsDB, and (with the service role) the only
// writer of `matches` rows from the feed. Never deletes anything: a failed refresh keeps the old rows.
// Reads env: INTERNAL_JOB_SECRET (or derived from the service key, _shared/internal-secret.ts), SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TSDB_KEY (optional, default 123).
// Raw-response cache in Netlify Blobs is not wired: @netlify/blobs is not a dependency yet (see hand-off).
import { createHash, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { refreshMatches, type MatchRow, type RefreshResult } from './_shared/tsdb';
import { internalJobSecret } from './_shared/internal-secret';

export interface RefreshDeps {
  secret: string | undefined;
  run: () => Promise<RefreshResult>;
  save: (rows: MatchRow[]) => Promise<void>;
  /** Epoch ms of the newest `tsdb:` row's updated_at, or null when there is none. */
  newestUpdate?: () => Promise<number | null>;
  now?: () => number;
}

/** Skip a run when the feed was refreshed less than this long ago (stops repeat triggers). */
export const COOLDOWN_MS = 30 * 60_000;

/** Constant-time string comparison (hash both so lengths never leak). */
export function secretMatches(provided: string | null, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  const a = createHash('sha256').update(provided).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

export async function handleRefresh(req: Request, deps: RefreshDeps): Promise<Response> {
  if (!secretMatches(req.headers.get('x-internal-secret'), deps.secret)) {
    // The caller already got 202 from Netlify, so this log line is the only trace of a rejected call.
    console.error('refresh-matches-background: unauthorized', deps.secret ? 'secret mismatch' : 'no internal secret set');
    return new Response(JSON.stringify({ error: 'unauthorized' }), {
      status: 401,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    });
  }
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST' } });

  const newest = deps.newestUpdate ? await deps.newestUpdate() : null;
  if (newest !== null && (deps.now?.() ?? Date.now()) - newest < COOLDOWN_MS) {
    console.log('refresh-matches-background: skipped (cooldown)');
    return new Response(JSON.stringify({ skipped: 'cooldown' }), { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  }

  const result = await deps.run();
  // Upsert only feed rows: ids 'tsdb:*'. Manual matches ('manual-<uuid>') are never touched.
  const rows = result.rows.filter((r) => r.source === 'thesportsdb' && r.id.startsWith('tsdb:'));
  if (rows.length > 0) await deps.save(rows);

  const summary = { calls: result.calls, upserted: rows.length, errors: result.errors, leagues: result.leagues };
  console.log('refresh-matches-background', JSON.stringify(summary));
  return new Response(JSON.stringify(summary), { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}

function realDeps(): RefreshDeps {
  return {
    secret: internalJobSecret().secret,
    run: () =>
      refreshMatches({
        fetch,
        sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
        now: () => Date.now(),
        key: process.env.TSDB_KEY,
      }),
    newestUpdate: async () => {
      const url = process.env.SUPABASE_URL;
      const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!url || !serviceKey) return null;
      const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const { data, error } = await db.from('matches').select('updated_at').like('id', 'tsdb:%').order('updated_at', { ascending: false }).limit(1);
      if (error || !data?.[0]?.updated_at) return null; // on error, run (a failed read must not block refreshes forever)
      return Date.parse(data[0].updated_at);
    },
    save: async (rows) => {
      const url = process.env.SUPABASE_URL;
      const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!url || !serviceKey) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set');
      const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const stamp = new Date().toISOString();
      const payload = rows.map((r) => ({ ...r, updated_at: stamp }));
      for (let i = 0; i < payload.length; i += 200) {
        const { error } = await db.from('matches').upsert(payload.slice(i, i + 200), { onConflict: 'id' });
        if (error) throw new Error(`upsert failed: ${error.code ?? ''} ${error.message}`);
      }
    },
  };
}

export default async (req: Request): Promise<Response> => {
  try {
    return await handleRefresh(req, realDeps());
  } catch (e) {
    console.error('refresh-matches-background: failed', e instanceof Error ? e.message : String(e));
    return new Response(null, { status: 500 });
  }
};
