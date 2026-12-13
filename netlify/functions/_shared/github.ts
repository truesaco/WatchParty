// GitHub Git Data API (doc 06 §5, D2, D4). Used ONLY by agent-approve, with GITHUB_TOKEN passed in.
// Atomic multi-file commit: ref -> commit (base tree) -> [stale check on the tree] -> POST trees ->
// POST commits -> PATCH ref with force:false (a non-fast-forward 422 means main moved: stale).
// Never logs or returns the token or raw GitHub error text.
import { createHash } from 'node:crypto';

export const REPO = { owner: 'truesaco', repo: 'WatchParty' } as const;
const API = 'https://api.github.com';

export interface GitHubDeps {
  fetch: typeof fetch;
  token: string;
}

export class GitHubError extends Error {
  constructor(readonly status: number) {
    super(`github ${status}`);
    this.name = 'GitHubError';
  }
}

async function gh<T>(deps: GitHubDeps, method: string, path: string, body?: unknown): Promise<T> {
  const res = await deps.fetch(`${API}/repos/${REPO.owner}/${REPO.repo}${path}`, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${deps.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
      'User-Agent': 'watchparty-agent-console',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new GitHubError(res.status);
  return (await res.json()) as T;
}

/** Git's blob id for UTF-8 text: sha1("blob <bytes>\0<content>"). Same as `git hash-object`. */
export function gitBlobSha(content: string): string {
  const buf = Buffer.from(content, 'utf8');
  return createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
}

export interface Head {
  commitSha: string;
  treeSha: string;
}

export async function getHead(deps: GitHubDeps): Promise<Head> {
  const ref = await gh<{ object: { sha: string } }>(deps, 'GET', '/git/ref/heads/main');
  const commit = await gh<{ tree: { sha: string } }>(deps, 'GET', `/git/commits/${ref.object.sha}`);
  return { commitSha: ref.object.sha, treeSha: commit.tree.sha };
}

/** Current blob SHA on main for each path (null = file absent). One recursive tree read. */
export async function blobShas(deps: GitHubDeps, treeSha: string, paths: string[]): Promise<Map<string, string | null>> {
  const tree = await gh<{ truncated?: boolean; tree: Array<{ path: string; type: string; sha: string }> }>(
    deps,
    'GET',
    `/git/trees/${treeSha}?recursive=1`,
  );
  if (tree.truncated) throw new GitHubError(507); // cannot prove the files are unchanged: fail closed
  const byPath = new Map(tree.tree.filter((e) => e.type === 'blob').map((e) => [e.path, e.sha]));
  return new Map(paths.map((p) => [p, byPath.get(p) ?? null]));
}

export interface CommitFile {
  path: string;
  action: 'create' | 'update' | 'delete';
  content?: string;
}

export type CommitResult = { ok: true; sha: string } | { ok: false; reason: 'stale' };

/** Builds one commit on top of `head` and fast-forwards main. Never force. */
export async function commitFiles(deps: GitHubDeps, head: Head, files: CommitFile[], message: string): Promise<CommitResult> {
  const tree = await gh<{ sha: string }>(deps, 'POST', '/git/trees', {
    base_tree: head.treeSha,
    tree: files.map((f) =>
      f.action === 'delete'
        ? { path: f.path, mode: '100644', type: 'blob', sha: null } // sha:null deletes; never both sha and content
        : { path: f.path, mode: '100644', type: 'blob', content: f.content ?? '' },
    ),
  });
  const commit = await gh<{ sha: string }>(deps, 'POST', '/git/commits', { message, tree: tree.sha, parents: [head.commitSha] });
  try {
    await gh(deps, 'PATCH', '/git/refs/heads/main', { sha: commit.sha, force: false });
  } catch (e) {
    if (e instanceof GitHubError && e.status === 422) return { ok: false, reason: 'stale' }; // main moved
    throw e;
  }
  return { ok: true, sha: commit.sha };
}
