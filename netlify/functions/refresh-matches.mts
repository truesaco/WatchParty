// Scheduled every 6 h (D3). Trigger only: the paced TheSportsDB calls take ~80 s, far over the 30 s
// scheduled-function limit, so this just POSTs to the background function and returns.
// Reads env: INTERNAL_JOB_SECRET, or SUPABASE_SERVICE_ROLE_KEY to derive it (_shared/internal-secret.ts),
// and URL (production address; the scheduler's context.site.url and DEPLOY_URL are fallbacks).
// A background function always answers 202, even when its handler then rejects the call, so the
// background function logs its own outcome; this one logs the trigger status on every run.
import type { Config, Context } from '@netlify/functions';
import { internalJobSecret } from './_shared/internal-secret';

export const config: Config = { schedule: '0 */6 * * *' };

export interface TriggerDeps {
  siteUrl: string | undefined;
  secret: string | undefined;
  fetch: typeof fetch;
}

export async function triggerRefresh(deps: TriggerDeps): Promise<{ ok: boolean; status: number | null; reason?: string }> {
  if (!deps.secret) return { ok: false, status: null, reason: 'no internal secret (set INTERNAL_JOB_SECRET or SUPABASE_SERVICE_ROLE_KEY)' };
  if (!deps.siteUrl) return { ok: false, status: null, reason: 'site URL unknown' };
  try {
    const res = await deps.fetch(new URL('/.netlify/functions/refresh-matches-background', deps.siteUrl), {
      method: 'POST',
      headers: { 'x-internal-secret': deps.secret },
      signal: AbortSignal.timeout(10_000),
    });
    // A background function answers 202 with no body; anything else (401, 404) is a problem.
    return { ok: res.status === 202 || res.ok, status: res.status };
  } catch (e) {
    return { ok: false, status: null, reason: `request failed: ${e instanceof Error ? e.name : 'error'}` };
  }
}

export default async (_req: Request, context?: Context): Promise<Response> => {
  const { secret, source } = internalJobSecret();
  const result = await triggerRefresh({
    siteUrl: process.env.URL || context?.site?.url || process.env.DEPLOY_URL,
    secret,
    fetch,
  });
  if (result.ok) console.log('refresh-matches: triggered', result.status, `secret=${source}`);
  else console.error('refresh-matches: trigger failed', result.status, result.reason ?? '', `secret=${source}`);
  return new Response(null, { status: 200 });
};
