// Agent Console path and content rules (doc 06 §6, D6, D19). Enforced when a proposal is saved
// (agent-job-background) AND again at approval (agent-approve). Deny wins over allow.
// Agents can never change this file: netlify/** is denied.
//
// NOTE D23 item 4: before GITHUB_TOKEN is ever added, tests/**, **/*.test.*, **/*.spec.*, **/__tests__/**
// and **/*.config.* must move to DENY (see D23_TOKEN_GATE_DENY). Today tests/** is still allowed (D6/D19),
// which is safe only because Approve is off (no token, D20).
import { posix } from 'node:path';

export const ALLOW = ['src/**', 'public/**', 'docs/**', 'tests/**', 'index.html'];
export const DENY = [
  '.github/**', '.claude/**', '.env*', '**/.env*', '**/*.pem', '**/*.key',
  'netlify.toml', 'netlify/**',
  'package.json', 'package-lock.json', 'pnpm-lock.yaml',
  'supabase/**',
  'public/_headers', 'public/_redirects', 'scripts/**',
  'docs/decisions.md', 'docs/scripts/**', // D19
];
/** D23 item 4: to be added to DENY before GITHUB_TOKEN is set (not active in v1). */
export const D23_TOKEN_GATE_DENY = ['tests/**', '**/*.test.*', '**/*.spec.*', '**/__tests__/**', '**/*.config.*'];

export const MAX_FILES = 20;
export const MAX_FILE_BYTES = 200 * 1024;
const MAX_PATH = 200;

/** Minimal glob -> RegExp: `**` any depth (also zero dirs for `** /`), `*` within one segment. */
export function globToRegExp(glob: string): RegExp {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      if (glob[i + 2] === '/') {
        re += '(?:.*/)?';
        i += 2;
      } else {
        re += '.*';
        i += 1;
      }
    } else if (c === '*') re += '[^/]*';
    else re += c.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}
const ALLOW_RE = ALLOW.map(globToRegExp);
const DENY_RE = DENY.map(globToRegExp);

export type PathCheck = { ok: true; path: string } | { ok: false; reason: string };

/** Syntax rules shared by read and write: relative POSIX path, no traversal, no hidden segments. */
function syntaxOk(p: unknown): p is string {
  if (typeof p !== 'string' || p.length === 0 || p.length > MAX_PATH) return false;
  if (p.includes('\0') || p.includes('\\')) return false;
  if (!/^[\w\-./]+$/.test(p)) return false; // also rejects %2e, spaces, unicode look-alikes
  if (p.startsWith('/') || p.endsWith('/') || p.includes('//') || p.includes('..')) return false;
  if (posix.normalize(p) !== p) return false;
  if (p.split('/').some((seg) => seg.startsWith('.'))) return false; // ./x, .env, .github, hidden files
  return true;
}

/** May an agent WRITE this path? */
export function checkPath(p: unknown): PathCheck {
  if (!syntaxOk(p)) return { ok: false, reason: 'bad path' };
  if (DENY_RE.some((r) => r.test(p))) return { ok: false, reason: `path not allowed: ${p}` };
  if (!ALLOW_RE.some((r) => r.test(p))) return { ok: false, reason: `path not allowed: ${p}` };
  return { ok: true, path: p };
}

/** May an agent READ this path from the bundled snapshot? Same roots; denied-for-write docs are readable. */
export function checkReadPath(p: unknown): PathCheck {
  if (!syntaxOk(p)) return { ok: false, reason: 'bad path' };
  if (!ALLOW_RE.some((r) => r.test(p))) return { ok: false, reason: `not in the snapshot: ${p}` };
  if (/\.(pem|key)$/.test(p)) return { ok: false, reason: `not readable: ${p}` };
  return { ok: true, path: p };
}

// Same families as scripts/scan-secrets.mjs (kept in sync by hand; any JWT is refused here, even anon).
const SECRET_PATTERNS: Array<[string, RegExp]> = [
  ['Anthropic key', /sk-ant-/],
  ['GitHub token', /github_pat_|\bghp_/],
  ['Supabase secret key', /sb_secret_/],
  ['JWT', /eyJhbGciOi/],
  ['service role', /SERVICE_ROLE/],
  ['secret-looking public env var', /\b(?:VITE|PUBLIC|NEXT_PUBLIC)_[A-Z0-9_]*(?:SECRET|TOKEN|PRIVATE|PASSWORD|SERVICE|API_KEY)/],
];

export function secretHits(text: string): string[] {
  return SECRET_PATTERNS.filter(([, re]) => re.test(text)).map(([label]) => label);
}

export type FileAction = 'create' | 'update' | 'delete';
export interface ProposedFile {
  path: string;
  action: FileAction;
  content?: string;
}

/** Validates a whole proposal's file list. Returns the problems (empty = valid). */
export function validateFiles(files: unknown): string[] {
  if (!Array.isArray(files) || files.length === 0) return ['no files'];
  if (files.length > MAX_FILES) return [`too many files (max ${MAX_FILES})`];
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const raw of files) {
    const f = raw as Partial<ProposedFile> | null;
    if (!f || typeof f !== 'object') {
      problems.push('bad file entry');
      continue;
    }
    const pc = checkPath(f.path);
    if (!pc.ok) {
      problems.push(pc.reason);
      continue;
    }
    if (seen.has(pc.path)) problems.push(`duplicate path: ${pc.path}`);
    seen.add(pc.path);
    if (f.action !== 'create' && f.action !== 'update' && f.action !== 'delete') {
      problems.push(`bad action for ${pc.path}`);
      continue;
    }
    if (f.action === 'delete') {
      if (f.content !== undefined && f.content !== null) problems.push(`delete must not carry content: ${pc.path}`);
      continue;
    }
    if (typeof f.content !== 'string') {
      problems.push(`missing content: ${pc.path}`);
      continue;
    }
    if (Buffer.byteLength(f.content, 'utf8') > MAX_FILE_BYTES) problems.push(`file too large: ${pc.path}`);
    if (f.content.includes('\0') || f.content.includes('�')) problems.push(`not UTF-8 text: ${pc.path}`);
    const hits = secretHits(f.content);
    if (hits.length) problems.push(`secret-shaped content in ${pc.path}: ${hits.join(', ')}`);
  }
  return problems;
}
