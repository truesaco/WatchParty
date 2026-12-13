// GET /api/agent-list (admin + Google session, D23). Agent cards from generated/agents.json (D10, never the
// system prompts), which features are on (booleans only, never key values, D20), and the deploy budget (D16, D24).
// Deploy status: service-role `deploy_status()` AFTER requireAdmin, the same source agent-approve uses, so the
// console shows exactly the numbers Approve will enforce. (`admin_deploy_status()` with the caller's token would
// repeat the is_admin() check in the DB, but needs a second client and can disagree with Approve's view.)
// Reads env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and only the PRESENCE of ANTHROPIC_API_KEY / GITHUB_TOKEN.
import type { Config } from '@netlify/functions';
import { guarded, json, requireAdmin, supabaseAdmin } from './_shared/auth';
import { listAgents } from './_shared/claude';

export const config: Config = { path: '/api/agent-list' };

export interface DeployStatus {
  used: number;
  limit: number;
  stop_at: number;
  source: 'deploy_log' | 'approvals';
  credits_over_80: boolean;
}

/** Reads deploy_status() with the service role. null when unavailable (the UI says so; Approve fails closed). */
export async function readDeployStatus(): Promise<DeployStatus | null> {
  try {
    const { data, error } = await supabaseAdmin().rpc('deploy_status');
    if (error || !data || typeof data !== 'object') return null;
    const d = data as Record<string, unknown>;
    if (typeof d.used !== 'number' || typeof d.limit !== 'number' || typeof d.stop_at !== 'number') return null;
    return {
      used: d.used,
      limit: d.limit,
      stop_at: Math.min(d.stop_at, 8), // D16: never later than 8
      source: d.source === 'deploy_log' ? 'deploy_log' : 'approvals',
      credits_over_80: d.credits_over_80 === true,
    };
  } catch {
    return null;
  }
}

export const handler = guarded(async (req) => {
  await requireAdmin(req);
  if (req.method !== 'GET') return json({ error: 'method_not_allowed' }, 405, { allow: 'GET' });
  const hasClaude = !!process.env.ANTHROPIC_API_KEY;
  const hasGitHub = !!process.env.GITHUB_TOKEN;
  const agents = listAgents().map(({ id, name, role, model, description, personality, skills }) => ({
    id, name, role, model, description, personality, skills,
  }));
  return json({
    agents,
    features: { chat: hasClaude, approve: hasGitHub && hasClaude },
    deploys: await readDeployStatus(),
  });
});

export default handler;
