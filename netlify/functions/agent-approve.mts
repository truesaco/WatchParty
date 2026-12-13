// POST /api/agent-approve {id} — the ONLY reader of GITHUB_TOKEN (D4). Body carries only the proposal ID;
// file contents always come from the stored proposal, and everything is re-validated here (doc 06 §5).
// Order: requireAdmin -> D20 disabled (no GITHUB_TOKEN -> 503, before budget or any GitHub call) -> input
// -> quota (20/day) -> deploy budget via service-role deploy_status() (refuse at used >= stop_at (8) or
// credits_over_80, D16/D24; unavailable -> refuse) -> claim proposal pending -> approved -> budget re-check
// (deploy count + proposals in flight <= stop_at, else back to pending, 409) -> re-validate paths
// and content -> stale check (blob SHAs on main vs the snapshot) -> atomic commit (force:false) ->
// status committed + commit_sha (committed_at is stamped by a DB trigger) + audit row.
import type { Config } from '@netlify/functions';
import { disabled, guarded, json, requireAdmin, supabaseAdmin } from './_shared/auth';
import { readDeployStatus, takeQuota } from './_shared/ratelimit';
import { validateFiles } from './_shared/allowlist';
import { blobShas, commitFiles, getHead, type GitHubDeps } from './_shared/github';

// Served at /api/agent-approve by the /api/* rewrite in netlify.toml (a custom config.path was shadowed by the SPA rule).
export const config: Config = {};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface StoredFile {
  path: string;
  action: 'create' | 'update' | 'delete';
  content?: string;
  base_blob_sha: string | null;
}

export const handler = guarded(async (req) => {
  const { user } = await requireAdmin(req);
  const token = process.env.GITHUB_TOKEN;
  if (!token) return disabled(); // D20
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, { allow: 'POST' });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const keys = body && typeof body === 'object' ? Object.keys(body) : [];
  const id = (body as { id?: unknown } | null)?.id;
  if (keys.length !== 1 || typeof id !== 'string' || !UUID.test(id)) return json({ error: 'bad_request' }, 400); // ID only

  const db = supabaseAdmin();
  await takeQuota(db, user.id, 'approve');

  // Deploy budget (D3, D16, D24). Fail closed when the count is unavailable.
  const budget = await readDeployStatus();
  if (!budget) return json({ error: 'deploy_budget_unavailable' }, 503);
  if (budget.used >= budget.stop_at || budget.credits_over_80) {
    return json({ error: 'deploy_budget_reached', used: budget.used, stop_at: budget.stop_at, credits_over_80: budget.credits_over_80 }, 409);
  }

  // Claim the proposal atomically, so two clicks cannot commit it twice.
  const claim = await db
    .from('agent_proposals')
    .update({ status: 'approved', approved_by: user.id })
    .eq('id', id)
    .eq('status', 'pending')
    .select('id, agent_id, title, files')
    .maybeSingle();
  if (claim.error) return json({ error: 'server_error' }, 500);
  if (!claim.data) return json({ error: 'proposal_not_pending' }, 409);
  const proposal = claim.data as { id: string; agent_id: string; title: string; files: StoredFile[] };
  const setStatus = (status: 'pending' | 'rejected' | 'stale') => db.from('agent_proposals').update({ status }).eq('id', id);

  // Re-check the budget AFTER the claim (security review 2026-12-13): two approvals of different proposals at
  // 7 used would both pass the check above. Count the proposals in flight (status 'approved', this one included)
  // FIRST, then re-read the deploy count. A proposal that commits in between is counted twice (refuse early,
  // fail safe), never zero times, and of two racing approvals the later reader always sees the other.
  // A row left 'approved' by a crash keeps counting until fixed by hand (fail safe).
  const inflight = await db.from('agent_proposals').select('id', { count: 'exact', head: true }).eq('status', 'approved');
  const after = await readDeployStatus();
  if (inflight.error || typeof inflight.count !== 'number' || !after) {
    await setStatus('pending');
    return json({ error: 'deploy_budget_unavailable' }, 503);
  }
  if (after.used + inflight.count > after.stop_at || after.credits_over_80) {
    await setStatus('pending');
    return json({ error: 'deploy_budget_reached', used: after.used, in_flight: inflight.count, stop_at: after.stop_at, credits_over_80: after.credits_over_80 }, 409);
  }

  // Re-validate: the rules may have changed since the proposal was saved.
  const files = Array.isArray(proposal.files) ? proposal.files : [];
  const problems = validateFiles(files.map(({ path, action, content }) => ({ path, action, content })));
  if (problems.length || files.some((f) => f.base_blob_sha !== null && typeof f.base_blob_sha !== 'string')) {
    await setStatus('rejected');
    await db.from('agent_audit').insert({ actor: user.id, action: 'reject', agent_id: proposal.agent_id, proposal_id: id });
    return json({ error: 'proposal_invalid', problems }, 422);
  }

  const gh: GitHubDeps = { fetch, token };
  try {
    const head = await getHead(gh);
    const current = await blobShas(gh, head.treeSha, files.map((f) => f.path));
    if (files.some((f) => current.get(f.path) !== f.base_blob_sha)) {
      await setStatus('stale');
      return json({ error: 'stale' }, 409);
    }
    const title = proposal.title.replace(/[\r\n]+/g, ' ').slice(0, 100);
    // Approved-by carries the admin's user id, not an email: commits to a public repo are forever.
    const message = `agent(${proposal.agent_id}): ${title}\n\nApproved-by: ${user.id}\nProposal: ${id}\n`;
    const result = await commitFiles(gh, head, files, message);
    if (!result.ok) {
      await setStatus('stale');
      return json({ error: 'stale' }, 409);
    }
    const done = await db.from('agent_proposals').update({ status: 'committed', commit_sha: result.sha }).eq('id', id);
    if (done.error) console.error('agent-approve: committed but status update failed', id); // D24 count may lag: check by hand
    await db.from('agent_audit').insert({ actor: user.id, action: 'approve', agent_id: proposal.agent_id, proposal_id: id, commit_sha: result.sha });
    return json({ ok: true, commit_sha: result.sha });
  } catch {
    console.error('agent-approve: GitHub step failed');
    await setStatus('pending'); // nothing was committed; the admin can retry
    return json({ error: 'github_unavailable' }, 502);
  }
});

export default handler;
