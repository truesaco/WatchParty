// GET /api/agent-list (admin + Google session, D23). Agent cards from generated/agents.json (D10, never the
// system prompts), which features are on (booleans only, never key values, D20), and the deploy budget (D16, D24).
// Deploy status: service-role `deploy_status()` AFTER requireAdmin, the same source agent-approve uses, so the
// console shows exactly the numbers Approve will enforce. (`admin_deploy_status()` with the caller's token would
// repeat the is_admin() check in the DB, but needs a second client and can disagree with Approve's view.)
// Reads env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and only the PRESENCE of ANTHROPIC_API_KEY / GITHUB_TOKEN.
import type { Config } from '@netlify/functions';
import { guarded, json, requireAdmin } from './_shared/auth';
import { readDeployStatus } from './_shared/ratelimit';
import { listAgents } from './_shared/claude';

// Served at /api/agent-list by the /api/* rewrite in netlify.toml (a custom config.path was shadowed by the SPA rule).
export const config: Config = {};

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
