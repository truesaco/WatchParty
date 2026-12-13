// POST /api/agent-job-start {agentId, task} -> 202 {jobId}. Queues a code-change job (doc 06 §4).
// Order: requireAdmin -> D20 disabled check (no ANTHROPIC_API_KEY -> 503 before any other work) -> input
// -> quota (10/day) -> agent_jobs row -> trigger agent-job-background with INTERNAL_JOB_SECRET.
// Never calls GitHub (D4). Reads env: ANTHROPIC_API_KEY (presence), INTERNAL_JOB_SECRET, URL.
import type { Config } from '@netlify/functions';
import { disabled, guarded, json, requireAdmin, supabaseAdmin } from './_shared/auth';
import { takeQuota } from './_shared/ratelimit';
import { getAgent } from './_shared/claude';

// Served at /api/agent-job-start by the /api/* rewrite in netlify.toml (a custom config.path was shadowed by the SPA rule).
export const config: Config = {};
const MAX_TASK = 4000;

export const handler = guarded(async (req) => {
  const { user } = await requireAdmin(req);
  if (!process.env.ANTHROPIC_API_KEY) return disabled(); // D20
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, { allow: 'POST' });
  const secret = process.env.INTERNAL_JOB_SECRET;
  if (!secret) {
    console.error('agent-job-start: INTERNAL_JOB_SECRET is not set');
    return json({ error: 'agent_console_disabled' }, 503);
  }

  let input: { agentId?: unknown; task?: unknown };
  try {
    input = (await req.json()) as typeof input;
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const agent = getAgent(input?.agentId);
  if (!agent) return json({ error: 'unknown_agent' }, 404);
  const task = typeof input.task === 'string' ? input.task.trim() : '';
  if (!task || task.length > MAX_TASK) return json({ error: 'bad_request' }, 400);

  const db = supabaseAdmin();
  await takeQuota(db, user.id, 'job');
  const { data, error } = await db
    .from('agent_jobs')
    .insert({ agent_id: agent.id, task, created_by: user.id, status: 'queued' })
    .select('id')
    .single();
  if (error || !data) return json({ error: 'server_error' }, 500);
  const jobId = (data as { id: string }).id;
  await db.from('agent_audit').insert({ actor: user.id, action: 'job', agent_id: agent.id });

  const site = process.env.URL ?? new URL(req.url).origin;
  try {
    const res = await fetch(new URL('/.netlify/functions/agent-job-background', site), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-internal-secret': secret },
      body: JSON.stringify({ jobId }),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status !== 202 && !res.ok) throw new Error(`trigger ${res.status}`);
  } catch {
    console.error('agent-job-start: could not start the background job');
    await db.from('agent_jobs').update({ status: 'failed', updated_at: new Date().toISOString() }).eq('id', jobId);
    return json({ error: 'job_start_failed' }, 502);
  }
  return json({ jobId }, 202);
});

export default handler;
