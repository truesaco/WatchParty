// Example 1: the Agent Console job loop: tools over the bundled snapshot, stop_reason handling,
// a step cap, and propose_change gated by the path allow-list. The client is injected; in the
// real background function it is `new Anthropic()` (key from ANTHROPIC_API_KEY, server only).
// Run: node knowledge/agent-console-engineer/examples/01-job-tool-loop.mjs
import assert from 'node:assert/strict';

// Mirrors docs/06-agent-console.md §"Path allow-list" (enforced at proposal AND at approval).
const ALLOW = [/^src\//, /^public\//, /^docs\//, /^tests\//, /^index\.html$/];
const DENY = [/^\.github\//, /^\.claude\//, /(^|\/)\.env/, /\.(pem|key)$/, /^netlify\.toml$/, /^netlify\//,
  /^package\.json$/, /^package-lock\.json$/, /^pnpm-lock\.yaml$/, /^supabase\//, /^public\/_(headers|redirects)$/, /^scripts\//];
export const pathAllowed = (p) => /^[\w\-./]+$/.test(p) && !p.includes('..') && !p.includes('//') && !p.startsWith('/') && !DENY.some((r) => r.test(p)) && ALLOW.some((r) => r.test(p));

const tools = [
  { name: 'read_file', description: 'Read a file from the bundled source snapshot.', strict: true,
    input_schema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'], additionalProperties: false } },
  { name: 'propose_change', description: 'Propose new full contents for files. Nothing is committed until a human clicks Approve.', strict: true,
    input_schema: { type: 'object', properties: { summary: { type: 'string' }, files: { type: 'array', items: { type: 'object',
      properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'], additionalProperties: false } } },
      required: ['summary', 'files'], additionalProperties: false } },
];

export async function runJob({ client, snapshot, prompt, maxSteps = 8 }) {
  const messages = [{ role: 'user', content: prompt }];
  let proposal = null;
  for (let step = 0; step < maxSteps; step++) {
    const res = await client.messages.create({ model: 'claude-opus-5-5', max_tokens: 8000, system: 'You are pwa-engineer...', tools, tool_choice: { type: 'auto' }, messages });
    if (res.stop_reason === 'refusal') return { status: 'refused', details: res.stop_details };
    if (res.stop_reason === 'max_tokens') return { status: 'truncated' };
    messages.push({ role: 'assistant', content: res.content });            // append unchanged
    if (res.stop_reason !== 'tool_use') return { status: 'done', proposal, text: res.content.find((b) => b.type === 'text')?.text };
    const results = [];
    for (const call of res.content.filter((b) => b.type === 'tool_use')) {
      let content; let isError = false;
      if (call.name === 'read_file') {
        content = snapshot[call.input.path] ?? (isError = true, `not found: ${call.input.path}`);
      } else if (call.name === 'propose_change') {
        const bad = call.input.files.filter((f) => !pathAllowed(f.path)).map((f) => f.path);
        if (bad.length) { isError = true; content = `Rejected: paths not allowed: ${bad.join(', ')}`; }
        else { proposal = call.input; content = 'Proposal saved for human review.'; }
      } else { isError = true; content = `unknown tool ${call.name}`; }
      results.push({ type: 'tool_result', tool_use_id: call.id, content, ...(isError ? { is_error: true } : {}) });
    }
    messages.push({ role: 'user', content: results });
  }
  return { status: 'step_limit', proposal };
}

// --- scripted fake model ---
function fakeClient(script) {
  let i = 0; const seen = [];
  return { seen, messages: { create: async (req) => { seen.push(structuredClone(req.messages)); return script[i++]; } } };
}
const snapshot = { 'src/app.js': 'console.log(1)' };
const tu = (id, name, input) => ({ type: 'tool_use', id, name, input });

const c1 = fakeClient([
  { stop_reason: 'tool_use', content: [tu('t1', 'read_file', { path: 'src/app.js' })] },
  { stop_reason: 'tool_use', content: [tu('t2', 'propose_change', { summary: 'edit CI', files: [{ path: '.github/workflows/ci.yml', content: 'x' }] })] },
  { stop_reason: 'tool_use', content: [tu('t3', 'propose_change', { summary: 'log 2', files: [{ path: 'src/app.js', content: 'console.log(2)' }] })] },
  { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Proposed a change to src/app.js.' }] },
]);
const r1 = await runJob({ client: c1, snapshot, prompt: 'Change the log' });
assert.equal(r1.status, 'done');
assert.deepEqual(r1.proposal.files.map((f) => f.path), ['src/app.js']);
const thirdCall = c1.seen[2];
assert.equal(thirdCall.at(-1).content[0].is_error, true);                  // CI path was rejected back to the model
assert.match(thirdCall.at(-1).content[0].content, /\.github\/workflows/);

const r2 = await runJob({ client: fakeClient([{ stop_reason: 'refusal', stop_details: { category: 'cyber' }, content: [] }]), snapshot, prompt: 'x' });
assert.equal(r2.status, 'refused');
const loop = Array.from({ length: 10 }, (_, k) => ({ stop_reason: 'tool_use', content: [tu('l' + k, 'read_file', { path: 'src/app.js' })] }));
assert.equal((await runJob({ client: fakeClient(loop), snapshot, prompt: 'x', maxSteps: 3 })).status, 'step_limit');

for (const [p, ok] of [['src/ui/x.js', true], ['tests/e2e/a.spec.ts', true], ['index.html', true], ['netlify/functions/matches.mjs', false],
  ['netlify/functions/agent-approve.mts', false], ['.github/workflows/x.yml', false], ['.env', false], ['src/.env.local', false],
  ['src/../.env', false], ['/etc/passwd', false], ['src//x.js', false], ['.claude/agents/a.md', false], ['netlify.toml', false],
  ['supabase/migrations/1.sql', false], ['public/_headers', false], ['package.json', false], ['src/%2e%2e/x', false]])
  assert.equal(pathAllowed(p), ok, p);
console.log('OK: tool loop, is_error feedback, refusal, step cap and allow-list all behave');
