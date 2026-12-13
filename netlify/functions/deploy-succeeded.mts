// Event function (D16, D24): Netlify runs it after each successful deploy. It writes one
// public.deploy_log row per PRODUCTION deploy, so the monthly budget (D3, D16) counts human pushes too.
// Fails safe: a forged or mismatched call can only add rows, which makes Approve stop earlier, never later.
// Reads env: SITE_ID (Netlify site ID, Functions scope), SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (secret).
// Always answers 200 with a generic body, and never logs the payload. The payload shape and how Netlify
// signs or limits event calls are TO VERIFY on the first production deploy (see README, step 9).
import { createClient } from '@supabase/supabase-js';

type Env = Record<string, string | undefined>;

export interface DeployEvent {
  deployId: string;
  commitRef: string | null;
  context: string | null;
  siteId: string | null;
}

const DEPLOY_ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Reads the deploy fields. Accepts the deploy object as the body, or wrapped in `payload`
 * (wrapper shape to verify). Returns null when there is no usable deploy ID.
 */
export function readDeployEvent(body: unknown): DeployEvent | null {
  if (!body || typeof body !== 'object') return null;
  const outer = body as Record<string, unknown>;
  const inner = outer.payload && typeof outer.payload === 'object' ? outer.payload : outer;
  const p = inner as Record<string, unknown>;
  const id = p.id ?? p.deploy_id;
  if (typeof id !== 'string' || !DEPLOY_ID.test(id)) return null;
  const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length <= max ? v : null);
  return {
    deployId: id,
    commitRef: str(p.commit_ref, 80),
    context: str(p.context, 40),
    siteId: str(p.site_id, 80),
  };
}

const ANSWER = (): Response =>
  new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

export async function handleDeploySucceeded(req: Request, env: Env): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    console.warn('deploy-succeeded: body is not JSON; ignored');
    return ANSWER();
  }

  const ev = readDeployEvent(body);
  if (!ev) {
    console.warn('deploy-succeeded: no usable deploy ID; ignored');
    return ANSWER();
  }
  if (ev.context !== 'production') {
    console.log('deploy-succeeded: not a production deploy; ignored');
    return ANSWER();
  }
  // Fail closed: an unset SITE_ID matches nothing.
  if (!env.SITE_ID || ev.siteId !== env.SITE_ID) {
    console.warn('deploy-succeeded: site ID mismatch or SITE_ID unset; ignored');
    return ANSWER();
  }
  const url = env.SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('deploy-succeeded: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not set');
    return ANSWER();
  }

  try {
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    // ON CONFLICT (deploy_id) DO NOTHING: a repeated event for the same deploy is harmless (D24).
    const { error } = await db.from('deploy_log').upsert(
      { deploy_id: ev.deployId, commit_ref: ev.commitRef, context: 'production' },
      { onConflict: 'deploy_id', ignoreDuplicates: true },
    );
    if (error) console.error('deploy-succeeded: insert failed', error.code ?? 'unknown');
    else console.log('deploy-succeeded: production deploy counted', ev.deployId);
  } catch {
    console.error('deploy-succeeded: unexpected error');
  }
  return ANSWER();
}

export default async (req: Request): Promise<Response> => handleDeploySucceeded(req, process.env);
