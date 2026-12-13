// GET /api/agent-job-status?id=<uuid> (admin + Google). Job status, progress events and the proposal diff
// (doc 06 §4: the page polls every 2 s). Read-only; works with the console off. File contents stay server
// side: the browser gets paths, actions and the server-computed diff (rendered as escaped text).
import type { Config } from '@netlify/functions';
import { guarded, json, requireAdmin, supabaseAdmin } from './_shared/auth';

// Served at /api/agent-job-status by the /api/* rewrite in netlify.toml (a custom config.path was shadowed by the SPA rule).
export const config: Config = {};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const handler = guarded(async (req) => {
  await requireAdmin(req);
  if (req.method !== 'GET') return json({ error: 'method_not_allowed' }, 405, { allow: 'GET' });
  const id = new URL(req.url).searchParams.get('id') ?? '';
  if (!UUID.test(id)) return json({ error: 'bad_request' }, 400);
  const db = supabaseAdmin();
  const job = await db.from('agent_jobs').select('id, agent_id, status, created_at, updated_at').eq('id', id).maybeSingle();
  if (job.error) return json({ error: 'server_error' }, 500);
  if (!job.data) return json({ error: 'not_found' }, 404);
  const [events, proposal] = await Promise.all([
    db.from('agent_job_events').select('id, kind, message, created_at').eq('job_id', id).order('id', { ascending: true }).limit(200),
    db.from('agent_proposals').select('id, title, rationale, diff, status, commit_sha, files, created_at').eq('job_id', id).maybeSingle(),
  ]);
  if (events.error || proposal.error) return json({ error: 'server_error' }, 500);
  const p = proposal.data as null | { files?: Array<{ path: string; action: string }> } & Record<string, unknown>;
  return json({
    job: job.data,
    events: events.data ?? [],
    proposal: p
      ? { ...p, files: (p.files ?? []).map((f) => ({ path: f.path, action: f.action })) }
      : null,
  });
});

export default handler;
