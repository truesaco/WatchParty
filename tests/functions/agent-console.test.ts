// Agent Console functions with mocked supabase-js, Claude and GitHub (no network, D17).
// Covers: the auth matrix incl. D23 (Google session for admin), D20 disabled state, chat streaming,
// Approve gates (budget at 8, denied paths, stale), the GitHub call order with force:false, and
// "no GitHub calls from jobs" (D4).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeDb, req, seedUsers, type Op } from './fakes';

const holder = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => holder.client }));

import { resetAuthClientForTests } from '../../netlify/functions/_shared/auth';
import { checkPath, validateFiles } from '../../netlify/functions/_shared/allowlist';
import { gitBlobSha } from '../../netlify/functions/_shared/github';
import { windowStart } from '../../netlify/functions/_shared/ratelimit';
import { runJob } from '../../netlify/functions/_shared/jobs';
import list from '../../netlify/functions/agent-list.mts';
import chat from '../../netlify/functions/agent-chat.mts';
import jobStart from '../../netlify/functions/agent-job-start.mts';
import approve from '../../netlify/functions/agent-approve.mts';
import jobBackground from '../../netlify/functions/agent-job-background.mts';

let db: ReturnType<typeof makeDb>;
let tokens: ReturnType<typeof seedUsers>;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  db = makeDb();
  tokens = seedUsers(db);
  holder.client = db.client;
  resetAuthClientForTests();
  vi.stubEnv('SUPABASE_URL', 'https://fixture-project.supabase.co');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'fixture-service-key');
  vi.stubEnv('ANTHROPIC_API_KEY', '');
  vi.stubEnv('GITHUB_TOKEN', '');
  vi.stubEnv('INTERNAL_JOB_SECRET', 'fixture-internal-secret');
  fetchMock = vi.fn(async () => new Response('unexpected network call', { status: 599 }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const deployStatus = (used: number, over = false) => (name: string) =>
  name === 'deploy_status'
    ? { data: { used, limit: 10, stop_at: 8, source: 'approvals', credits_over_80: over }, error: null }
    : name === 'bump_usage'
      ? { data: 1, error: null }
      : { data: null, error: { message: 'unknown rpc' } };

describe('agent-list: auth matrix (doc 06 §6, D22, D23)', () => {
  it('401 without a token, with an unknown token, and with no profile; always no-store', async () => {
    for (const t of [undefined, 'not-a-real-but-long-enough-token', tokens.noProfile]) {
      const res = await list(req('/api/agent-list', { token: t }));
      expect(res.status).toBe(401);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(await res.json()).toEqual({ error: 'unauthorized' });
    }
  });

  it('403 for a fan', async () => {
    const res = await list(req('/api/agent-list', { token: tokens.fan }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'forbidden' });
  });

  it('403 for an admin signed in with a password (amr password), D23', async () => {
    const res = await list(req('/api/agent-list', { token: tokens.adminPassword }));
    expect(res.status).toBe(403);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('403 for an admin with an oauth amr but no Google identity', async () => {
    db.state.users.get(tokens.adminGoogle)!.identities = [{ provider: 'email' }];
    expect((await list(req('/api/agent-list', { token: tokens.adminGoogle }))).status).toBe(403);
  });

  it('403 for a cross-origin request even with a valid admin token', async () => {
    const res = await list(req('/api/agent-list', { token: tokens.adminGoogle, headers: { origin: 'https://evil.example' } }));
    expect(res.status).toBe(403);
  });

  it('200 for admin + Google: cards without prompts, features off without keys, deploys from deploy_status()', async () => {
    db.state.rpc = deployStatus(3);
    const res = await list(req('/api/agent-list', { token: tokens.adminGoogle }));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await res.json();
    expect(body.features).toEqual({ chat: false, approve: false });
    expect(body.deploys).toEqual({ used: 3, limit: 10, stop_at: 8, source: 'approvals', credits_over_80: false });
    expect(body.agents.length).toBeGreaterThanOrEqual(14);
    expect(Object.keys(body.agents[0]).sort()).toEqual(['description', 'id', 'model', 'name', 'personality', 'role', 'skills']);
    expect(db.state.rpcs.map((r) => r.name)).toEqual(['deploy_status']);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('D20: console off without keys', () => {
  it('chat, job-start and approve return 503 agent_console_disabled with no quota, Claude or GitHub call', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const calls = [
      chat(req('/api/agent-chat', { token: tokens.adminGoogle, body: { agentId: 'pwa-engineer', messages: [{ role: 'user', content: 'hi' }] } })),
      jobStart(req('/api/agent-job-start', { token: tokens.adminGoogle, body: { agentId: 'pwa-engineer', task: 'x' } })),
      approve(req('/api/agent-approve', { token: tokens.adminGoogle, body: { id } })),
    ];
    for (const res of await Promise.all(calls)) {
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: 'agent_console_disabled' });
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(db.state.rpcs).toEqual([]);
  });

  it('the auth gate still runs first: a fan gets 403, not 503', async () => {
    const res = await chat(req('/api/agent-chat', { token: tokens.fan, body: {} }));
    expect(res.status).toBe(403);
  });
});

describe('agent-chat with a (fake) key and mocked Claude', () => {
  it('streams text deltas as SSE and ends with the stop reason', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'fixture-claude-key');
    const sse = [
      { type: 'message_start', message: { usage: { input_tokens: 12 } } },
      { type: 'ping' },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hola, ' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'soy Kai.' } },
      { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 5 } },
      { type: 'message_stop' },
    ]
      .map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`)
      .join('');
    fetchMock.mockImplementation(async () => new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } }));

    const res = await chat(req('/api/agent-chat', { token: tokens.adminGoogle, body: { agentId: 'pwa-engineer', messages: [{ role: 'user', content: 'hi' }] } }));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const events = (await res.text()).trim().split('\n\n').map((b) => JSON.parse(b.replace(/^data: /, '')));
    expect(events.filter((e) => e.text).map((e) => e.text).join('')).toBe('Hola, soy Kai.');
    expect(events.at(-1)).toEqual({ done: true, stop: 'end_turn' });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    const sent = JSON.parse(String(init.body));
    expect(sent.model).toBe('claude-sonnet-5-5'); // from the agent card, never from the client
    expect(sent.stream).toBe(true);
    expect(sent.system[0].text).toContain('**Personality:**'); // server-side prompt from the agent body
    expect(db.state.rpcs.map((r) => r.name)).toEqual(['bump_usage']);
  });

  it('429 over the hourly quota, before any Claude call', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'fixture-claude-key');
    db.state.rpc = () => ({ data: 31, error: null });
    const res = await chat(req('/api/agent-chat', { token: tokens.adminGoogle, body: { agentId: 'pwa-engineer', messages: [{ role: 'user', content: 'hi' }] } }));
    expect(res.status).toBe(429);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

// ---------- Approve ----------
const PID = '22222222-2222-4222-8222-222222222222';
const OLD = 'export const a = 1;\n';
const GONE = 'export const b = 2;\n';
const goodFiles = [
  { path: 'src/x.ts', action: 'update', content: 'export const a = 2;\n', base_blob_sha: gitBlobSha(OLD) },
  { path: 'src/old.ts', action: 'delete', base_blob_sha: gitBlobSha(GONE) },
];

/** `inflight`: what the post-claim count of 'approved' proposals returns (this one included); null = error. */
function proposalTable(files: unknown[], inflight: number | null = 1) {
  return (op: Op) => {
    if (op.table === 'agent_proposals' && op.action === 'update' && op.filters.some(([k, v]) => k === 'status' && v === 'pending')) {
      return { data: { id: PID, agent_id: 'frontend-engineer', title: 'Spanish labels', files }, error: null };
    }
    if (op.table === 'agent_proposals' && op.action === 'select' && op.filters.some(([k, v]) => k === 'status' && v === 'approved')) {
      return inflight === null ? { data: null, error: { message: 'down' }, count: null } : { data: null, error: null, count: inflight };
    }
    return { data: null, error: null };
  };
}

function fakeGitHub(opts: { mainBlobs?: Record<string, string>; moveDuringCommit?: boolean } = {}) {
  const log: Array<{ method: string; path: string; body?: Record<string, unknown>; auth?: string }> = [];
  const blobs = opts.mainBlobs ?? { 'src/x.ts': gitBlobSha(OLD), 'src/old.ts': gitBlobSha(GONE) };
  fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
    const u = new URL(url);
    expect(u.host).toBe('api.github.com');
    const path = u.pathname.replace('/repos/truesaco/WatchParty', '') + u.search;
    const headers = init.headers as Record<string, string>;
    log.push({ method: init.method!, path, body: init.body ? JSON.parse(String(init.body)) : undefined, auth: headers.Authorization });
    const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
    if (path === '/git/ref/heads/main') return reply(200, { object: { sha: 'c0' } });
    if (path === '/git/commits/c0') return reply(200, { tree: { sha: 't0' } });
    if (path === '/git/trees/t0?recursive=1')
      return reply(200, { truncated: false, tree: Object.entries(blobs).map(([p, sha]) => ({ path: p, type: 'blob', sha })) });
    if (path === '/git/trees') return reply(201, { sha: 't1' });
    if (path === '/git/commits') return reply(201, { sha: 'c1' });
    if (path === '/git/refs/heads/main') return opts.moveDuringCommit ? reply(422, { message: 'not a fast forward' }) : reply(200, { object: { sha: 'c1' } });
    return reply(404, {});
  });
  return log;
}

const approveReq = (body: unknown = { id: PID }) => approve(req('/api/agent-approve', { token: tokens.adminGoogle, body }));

describe('agent-approve with (fake) keys', () => {
  beforeEach(() => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'fixture-claude-key');
    vi.stubEnv('GITHUB_TOKEN', 'fixture-github-token');
  });

  it('accepts only {id}: extra fields (like file contents) are a 400', async () => {
    db.state.rpc = deployStatus(0);
    expect((await approveReq({ id: PID, files: [] })).status).toBe(400);
    expect((await approveReq({ id: 'nope' })).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses at 8 deploys, and when credits_over_80 is set, with no GitHub call and no claim (D16)', async () => {
    db.state.table = proposalTable(goodFiles);
    for (const [used, over] of [[8, false], [9, false], [2, true]] as const) {
      db.state.rpc = deployStatus(used, over);
      const res = await approveReq();
      expect(res.status).toBe(409);
      expect((await res.json()).error).toBe('deploy_budget_reached');
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(db.state.ops.filter((o) => o.table === 'agent_proposals')).toEqual([]);
  });

  const proposalStatusWrites = () =>
    db.state.ops.filter((o) => o.table === 'agent_proposals' && o.action === 'update').map((o) => (o.values as { status: string }).status);

  it('race at 7 used: a second approval in flight makes the post-claim re-check refuse and release the claim', async () => {
    db.state.rpc = deployStatus(7);
    db.state.table = proposalTable(goodFiles, 2);
    const res = await approveReq();
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'deploy_budget_reached', used: 7, in_flight: 2, stop_at: 8 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(proposalStatusWrites()).toEqual(['approved', 'pending']);
  });

  it('race at 7 used: the other approval committed between the two reads, so the re-read count refuses', async () => {
    let reads = 0;
    db.state.rpc = (name) => (name === 'deploy_status' ? deployStatus(reads++ === 0 ? 7 : 8)(name) : deployStatus(7)(name));
    db.state.table = proposalTable(goodFiles, 1);
    expect((await approveReq()).status).toBe(409);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(proposalStatusWrites()).toEqual(['approved', 'pending']);
  });

  it('post-claim re-check fails closed when the in-flight count is unavailable', async () => {
    db.state.rpc = deployStatus(1);
    db.state.table = proposalTable(goodFiles, null);
    expect((await approveReq()).status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(proposalStatusWrites()).toEqual(['approved', 'pending']);
  });

  it('refuses when the deploy count is unavailable (fail closed)', async () => {
    db.state.rpc = (name) => (name === 'bump_usage' ? { data: 1, error: null } : { data: null, error: { message: 'missing' } });
    expect((await approveReq()).status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['netlify.toml', 'docs/decisions.md', '.env', '../x', 'netlify/functions/agent-approve.mts', 'docs/scripts/rls-smoke.sql'])(
    're-validates at approval and rejects a stored proposal touching %s',
    async (path) => {
      db.state.rpc = deployStatus(1);
      db.state.table = proposalTable([{ path, action: 'update', content: 'x', base_blob_sha: 'abc' }]);
      const res = await approveReq();
      expect(res.status).toBe(422);
      expect(fetchMock).not.toHaveBeenCalled();
      const statusUpdates = db.state.ops.filter((o) => o.table === 'agent_proposals' && o.action === 'update').map((o) => (o.values as { status: string }).status);
      expect(statusUpdates).toEqual(['approved', 'rejected']);
    },
  );

  it('marks the proposal stale when a file changed on main since the snapshot, and never writes', async () => {
    db.state.rpc = deployStatus(1);
    db.state.table = proposalTable(goodFiles);
    const log = fakeGitHub({ mainBlobs: { 'src/x.ts': gitBlobSha('someone else edited it\n'), 'src/old.ts': gitBlobSha(GONE) } });
    const res = await approveReq();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('stale');
    expect(log.every((l) => l.method === 'GET')).toBe(true);
  });

  it('treats a non-fast-forward ref update (422) as stale', async () => {
    db.state.rpc = deployStatus(1);
    db.state.table = proposalTable(goodFiles);
    fakeGitHub({ moveDuringCommit: true });
    expect((await approveReq()).status).toBe(409);
  });

  it('happy path: one atomic commit, in order, force:false, then committed + audit', async () => {
    db.state.rpc = deployStatus(7);
    db.state.table = proposalTable(goodFiles);
    const log = fakeGitHub();
    const res = await approveReq();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, commit_sha: 'c1' });
    expect(log.map((l) => `${l.method} ${l.path}`)).toEqual([
      'GET /git/ref/heads/main',
      'GET /git/commits/c0',
      'GET /git/trees/t0?recursive=1',
      'POST /git/trees',
      'POST /git/commits',
      'PATCH /git/refs/heads/main',
    ]);
    expect(log.every((l) => l.auth === 'Bearer fixture-github-token')).toBe(true);
    const tree = log[3].body as { base_tree: string; tree: Array<Record<string, unknown>> };
    expect(tree.base_tree).toBe('t0');
    expect(tree.tree[0]).toEqual({ path: 'src/x.ts', mode: '100644', type: 'blob', content: 'export const a = 2;\n' });
    expect(tree.tree[1]).toEqual({ path: 'src/old.ts', mode: '100644', type: 'blob', sha: null });
    expect(log[4].body).toMatchObject({ tree: 't1', parents: ['c0'] });
    expect(String(log[4].body!.message)).toMatch(/^agent\(frontend-engineer\): Spanish labels\n\nApproved-by: .+\nProposal: 2222/);
    expect(log[5].body).toEqual({ sha: 'c1', force: false });
    const writes = db.state.ops.filter((o) => o.action !== 'select').map((o) => `${o.table}:${o.action}:${JSON.stringify(o.values)}`);
    expect(writes.some((w) => w.startsWith('agent_proposals:update:') && w.includes('"status":"committed"') && w.includes('"commit_sha":"c1"'))).toBe(true);
    expect(writes.some((w) => w.startsWith('agent_audit:insert:') && w.includes('"action":"approve"'))).toBe(true);
    expect(writes.some((w) => w.includes('committed_at'))).toBe(false); // stamped by the DB trigger
  });
});

describe('allow-list (doc 06 §6, D19)', () => {
  it.each([
    ['src/routes/home.tsx', true],
    ['index.html', true],
    ['docs/09-screens-v1.md', true],
    ['tests/x.test.ts', true], // allowed TODAY (D19); D23 item 4 must deny it before GITHUB_TOKEN is added
    ['netlify.toml', false],
    ['docs/decisions.md', false],
    ['docs/scripts/check-thesportsdb.sh', false],
    ['.env', false],
    ['src/.env.local', false],
    ['../x', false],
    ['src/../netlify.toml', false],
    ['/etc/passwd', false],
    ['src\\x.ts', false],
    ['src/x\0.ts', false],
    ['src/%2e%2e/x', false],
    ['src//x.ts', false],
    ['.github/workflows/x.yml', false],
    ['.claude/agents/a.md', false],
    ['public/_headers', false],
    ['package.json', false],
    ['supabase/migrations/1.sql', false],
    ['vite.config.ts', false],
  ])('%s -> %s', (p, ok) => expect(checkPath(p).ok).toBe(ok));

  it('rejects secret-shaped content and oversized proposals', () => {
    expect(validateFiles([{ path: 'src/a.ts', action: 'update', content: 'const k = "sk-ant-abc"' }])).toHaveLength(1);
    expect(validateFiles(Array.from({ length: 21 }, (_, i) => ({ path: `src/f${i}.ts`, action: 'create', content: '' })))).toHaveLength(1);
  });
});

describe('jobs (D4: no GitHub from the job loop)', () => {
  it('agent-job-background rejects a call without INTERNAL_JOB_SECRET, even with an admin Bearer', async () => {
    const res = await jobBackground(req('/.netlify/functions/agent-job-background', { token: tokens.adminGoogle, body: { jobId: PID } }));
    expect(res.status).toBe(401);
  });

  it('the tool loop reads the snapshot, saves a proposal, rejects denied paths, and only calls Claude', async () => {
    const replies = [
      { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'read_file', input: { path: 'index.html' } }] },
      { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't2', name: 'propose_change', input: { title: 'CI', rationale: '', files: [{ path: 'netlify.toml', action: 'update', content: 'x' }] } }] },
      { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't3', name: 'propose_change', input: { title: 'Doc', rationale: 'r', files: [{ path: 'docs/new-note.md', action: 'create', content: '# Note\n' }] } }] },
      { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Done.' }] },
    ];
    const claudeFetch = vi.fn(async (url: string) => {
      expect(url).toBe('https://api.anthropic.com/v1/messages');
      return new Response(JSON.stringify(replies.shift()), { status: 200 });
    });
    const saved: unknown[] = [];
    const out = await runJob(
      {
        claude: { fetch: claudeFetch as unknown as typeof fetch, apiKey: 'fixture-claude-key' },
        snapshotRoot: process.cwd(),
        now: () => 0,
        event: async () => {},
        saveProposal: async (d) => (saved.push(d), 'p1'),
      },
      { model: 'claude-sonnet-5-5', system: 's', task: 'Add a note' },
    );
    expect(out).toEqual({ status: 'done', proposalId: 'p1' });
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ title: 'Doc', files: [{ path: 'docs/new-note.md', action: 'create', base_blob_sha: null }] });
    const third = JSON.parse(String((claudeFetch.mock.calls[2] as unknown as [string, RequestInit])[1].body));
    expect(third.messages.at(-1).content[0]).toMatchObject({ is_error: true });
    expect(claudeFetch).toHaveBeenCalledTimes(4);
    expect(fetchMock).not.toHaveBeenCalled(); // global fetch (GitHub or anything else) never used
  });
});

describe('quota windows', () => {
  it('jobs and approvals reset at midnight Eastern, chat per UTC hour', () => {
    const t = new Date('2026-12-13T03:30:00Z'); // 22:30 ET on Dec 12
    expect(windowStart('job', t)).toBe('2026-12-12T05:00:00.000Z');
    expect(windowStart('chat', t)).toBe('2026-12-13T03:00:00.000Z');
  });
});
