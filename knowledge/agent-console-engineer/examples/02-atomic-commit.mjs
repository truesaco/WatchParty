// Example 2: Approve -> deploy-budget check -> stale check -> ONE atomic commit to main (Git Data API).
// fetch is injected and recorded, so this runs offline. Real calls use GITHUB_TOKEN from Netlify env (server only).
// Run: node knowledge/agent-console-engineer/examples/02-atomic-commit.mjs
import assert from 'node:assert/strict';

const API = 'https://api.github.com';
const headers = (token) => ({ Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' });

export async function commitProposal({ fetch, token, owner, repo, proposal, deploysThisMonth, budget = 10 }) {
  if (deploysThisMonth >= budget) return { ok: false, reason: 'deploy budget reached (D3)' };
  const gh = async (method, path, body) => {
    const res = await fetch(`${API}/repos/${owner}/${repo}${path}`, { method, headers: headers(token), body: body && JSON.stringify(body) });
    const json = await res.json();
    if (!res.ok) { const e = new Error(json.message); e.status = res.status; throw e; }
    return json;
  };
  const head = (await gh('GET', '/git/ref/heads/main')).object.sha;
  if (head !== proposal.baseCommit) return { ok: false, reason: 'stale: main moved since the proposal was made' };
  const baseTree = (await gh('GET', `/git/commits/${head}`)).tree.sha;
  const tree = await gh('POST', '/git/trees', {
    base_tree: baseTree,
    tree: proposal.files.map((f) => f.delete
      ? { path: f.path, mode: '100644', type: 'blob', sha: null }            // sha:null deletes
      : { path: f.path, mode: '100644', type: 'blob', content: f.content }),
  });
  const commit = await gh('POST', '/git/commits', { message: proposal.message, tree: tree.sha, parents: [head] });
  try {
    await gh('PATCH', '/git/refs/heads/main', { sha: commit.sha, force: false }); // fast-forward only
  } catch (e) {
    if (e.status === 422) return { ok: false, reason: 'stale: main moved during commit' };
    throw e;
  }
  return { ok: true, sha: commit.sha };
}

function fakeGitHub({ headSha = 'c0', moveDuringCommit = false } = {}) {
  const log = [];
  const fetch = async (url, init) => {
    const path = url.replace(`${API}/repos/truesaco/WatchParty`, '');
    const body = init.body ? JSON.parse(init.body) : undefined;
    log.push({ method: init.method, path, body, auth: init.headers.Authorization });
    const reply = (status, json) => ({ ok: status < 300, status, json: async () => json });
    if (init.method === 'GET' && path === '/git/ref/heads/main') return reply(200, { object: { sha: headSha } });
    if (init.method === 'GET' && path.startsWith('/git/commits/')) return reply(200, { tree: { sha: 't0' } });
    if (path === '/git/trees') return reply(201, { sha: 't1' });
    if (path === '/git/commits') return reply(201, { sha: 'c1' });
    if (path === '/git/refs/heads/main') return moveDuringCommit ? reply(422, { message: 'Update is not a fast forward' }) : reply(200, { object: { sha: 'c1' } });
    return reply(404, { message: 'Not Found' });
  };
  return { fetch, log };
}

const proposal = { baseCommit: 'c0', message: 'agent(pwa-engineer): offline banner\n\nApproved-by: admin', files: [
  { path: 'src/ui/offline.js', content: 'export const msg = "Offline";' }, { path: 'src/old.js', delete: true }] };
const args = { token: 'test-token', owner: 'truesaco', repo: 'WatchParty', proposal, deploysThisMonth: 3 };

const g = fakeGitHub();
assert.deepEqual(await commitProposal({ ...args, fetch: g.fetch }), { ok: true, sha: 'c1' });
assert.deepEqual(g.log.map((l) => `${l.method} ${l.path}`), ['GET /git/ref/heads/main', 'GET /git/commits/c0', 'POST /git/trees', 'POST /git/commits', 'PATCH /git/refs/heads/main']);
assert.equal(g.log[2].body.base_tree, 't0');
assert.equal(g.log[2].body.tree[1].sha, null);
assert.ok(!('content' in g.log[2].body.tree[1]));            // never both sha and content
assert.deepEqual(g.log[3].body.parents, ['c0']);
assert.equal(g.log[4].body.force, false);
assert.equal(g.log[0].auth, 'Bearer test-token');

assert.match((await commitProposal({ ...args, fetch: fakeGitHub({ headSha: 'c9' }).fetch })).reason, /stale/);
assert.match((await commitProposal({ ...args, fetch: fakeGitHub({ moveDuringCommit: true }).fetch })).reason, /stale/);
const b = fakeGitHub();
assert.match((await commitProposal({ ...args, deploysThisMonth: 10, fetch: b.fetch })).reason, /budget/);
assert.equal(b.log.length, 0);                               // no GitHub call when over budget
console.log('OK: one atomic commit (trees -> commits -> fast-forward ref), stale and budget guards work');
