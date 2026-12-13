// Scheduled every 6 h (D3). Trigger only: the paced TheSportsDB calls take ~80 s, far over the 30 s
// scheduled-function limit, so this just POSTs to the background function and returns.
// Reads env: INTERNAL_JOB_SECRET (and URL / DEPLOY_URL as a fallback for the site address).
import type { Config, Context } from '@netlify/functions';

export const config: Config = { schedule: '0 */6 * * *' };

export interface TriggerDeps {
  siteUrl: string | undefined;
  secret: string | undefined;
  fetch: typeof fetch;
}

export async function triggerRefresh(deps: TriggerDeps): Promise<{ ok: boolean; status: number | null; reason?: string }> {
  if (!deps.secret) return { ok: false, status: null, reason: 'INTERNAL_JOB_SECRET is not set' };
  if (!deps.siteUrl) return { ok: false, status: null, reason: 'site URL unknown' };
  try {
    const res = await deps.fetch(new URL('/.netlify/functions/refresh-matches-background', deps.siteUrl), {
      method: 'POST',
      headers: { 'x-internal-secret': deps.secret },
      signal: AbortSignal.timeout(10_000),
    });
    // A background function answers 202 with no body; anything else (401, 404) is a problem.
    return { ok: res.status === 202 || res.ok, status: res.status };
  } catch {
    return { ok: false, status: null, reason: 'request failed' };
  }
}

export default async (_req: Request, context?: Context): Promise<Response> => {
  const result = await triggerRefresh({
    siteUrl: context?.site?.url ?? process.env.URL ?? process.env.DEPLOY_URL,
    secret: process.env.INTERNAL_JOB_SECRET,
    fetch,
  });
  if (!result.ok) console.error('refresh-matches: trigger failed', result.status, result.reason ?? '');
  return new Response(null, { status: 200 });
};
