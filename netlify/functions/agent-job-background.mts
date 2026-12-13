// Background function (15 min; the caller gets 202). Started only by agent-job-start with
// x-internal-secret = INTERNAL_JOB_SECRET (constant-time compare; no user token, a Bearer is ignored).
// Idempotent: it claims the job with queued -> running, so a platform retry does nothing.
// Runs the tool loop on the bundled snapshot (D4: no GitHub, no token). Progress -> agent_job_events.
// Reads env: INTERNAL_JOB_SECRET, ANTHROPIC_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, COMMIT_REF.
import { createHash, timingSafeEqual } from 'node:crypto';
import { json, supabaseAdmin } from './_shared/auth';
import { getAgent, loadSystemPrompt, modelId } from './_shared/claude';
import { runJob, type JobDeps } from './_shared/jobs';

export function secretMatches(provided: string | null, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  const a = createHash('sha256').update(provided).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function handleJob(req: Request, overrides: Partial<Pick<JobDeps, 'claude' | 'snapshotRoot' | 'now'>> = {}): Promise<Response> {
  if (!secretMatches(req.headers.get('x-internal-secret'), process.env.INTERNAL_JOB_SECRET)) return json({ error: 'unauthorized' }, 401);
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, { allow: 'POST' });
  let jobId: unknown;
  try {
    jobId = ((await req.json()) as { jobId?: unknown }).jobId;
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  if (typeof jobId !== 'string' || !UUID.test(jobId)) return json({ error: 'bad_request' }, 400);

  const db = supabaseAdmin();
  const stamp = () => new Date().toISOString();
  // Claim: only a queued job starts. A retry or a second call finds it running/done and stops.
  const claim = await db
    .from('agent_jobs')
    .update({ status: 'running', updated_at: stamp() })
    .eq('id', jobId)
    .eq('status', 'queued')
    .select('id, agent_id, task, created_by')
    .maybeSingle();
  if (claim.error || !claim.data) return json({ ok: true, skipped: true });
  const job = claim.data as { id: string; agent_id: string; task: string; created_by: string };

  const event = async (kind: string, message: string) => {
    await db.from('agent_job_events').insert({ job_id: job.id, kind, message: message.slice(0, 500) });
  };
  const finish = async (status: 'done' | 'failed', message: string) => {
    await event(status === 'done' ? 'done' : 'error', message);
    await db.from('agent_jobs').update({ status, updated_at: stamp() }).eq('id', job.id);
    return json({ ok: status === 'done' });
  };

  const apiKey = process.env.ANTHROPIC_API_KEY;
  const agent = getAgent(job.agent_id);
  const system = agent ? loadSystemPrompt(agent.id) : null;
  if (!apiKey) return finish('failed', 'Agent Console is off (no Claude API key).');
  if (!agent || !system) return finish('failed', 'Agent not available.');
  await event('info', 'started');

  const outcome = await runJob(
    {
      claude: overrides.claude ?? { fetch, apiKey },
      snapshotRoot: overrides.snapshotRoot ?? process.cwd(),
      now: overrides.now ?? Date.now,
      event,
      saveProposal: async (draft) => {
        const { data, error } = await db
          .from('agent_proposals')
          .insert({
            job_id: job.id, agent_id: agent.id, title: draft.title, rationale: draft.rationale,
            base_sha: process.env.COMMIT_REF ?? 'unknown', files: draft.files, diff: draft.diff, status: 'pending',
          })
          .select('id')
          .single();
        if (error || !data) throw new Error('proposal insert failed');
        const id = (data as { id: string }).id;
        await db.from('agent_audit').insert({ actor: job.created_by, action: 'proposal', agent_id: agent.id, model: modelId(agent.model), proposal_id: id });
        return id;
      },
    },
    { model: modelId(agent.model), system, task: job.task },
  ).catch(() => ({ status: 'failed' as const, reason: 'job error' }));

  if (outcome.status === 'done') return finish('done', outcome.proposalId ? 'finished with a proposal' : 'finished without a proposal');
  return finish('failed', outcome.reason);
}

export default async (req: Request): Promise<Response> => {
  try {
    return await handleJob(req);
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('agent-job-background: error', e instanceof Error ? e.name : 'unknown');
    return json({ error: 'server_error' }, 500);
  }
};
