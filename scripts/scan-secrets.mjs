// Last step of `npm run build`: fail if anything secret-shaped reached dist/ (doc 05 §4, security-guardrails).
// The publishable key (sb_publishable_…) is public by design and is not flagged. A legacy anon JWT
// (role "anon") is allowed; any other JWT (service_role, unknown) fails.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const PATTERNS = [
  ['Anthropic key', /sk-ant-[A-Za-z0-9_-]{8,}/],
  ['GitHub token', /\b(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/],
  ['Supabase secret key', /sb_secret_[A-Za-z0-9_-]{8,}/],
  ['service role name', /SERVICE_ROLE/],
];
const JWT = /eyJ[A-Za-z0-9_-]{8,}\.(eyJ[A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]{8,}/g;

function jwtRole(payload) {
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).role ?? null;
  } catch {
    return null;
  }
}

/** Findings for one text blob. */
export function scanText(text) {
  const hits = [];
  for (const [label, re] of PATTERNS) if (re.test(text)) hits.push(label);
  for (const m of text.matchAll(JWT)) {
    const role = jwtRole(m[1]);
    if (role !== 'anon') hits.push(`JWT with role ${role ?? 'unknown'}`);
  }
  return hits;
}

export function scanDir(dir) {
  const out = [];
  const walk = (p) => {
    for (const f of readdirSync(p)) {
      const abs = join(p, f);
      if (statSync(abs).isDirectory()) walk(abs);
      else for (const h of scanText(readFileSync(abs, 'latin1'))) out.push(`${relative(dir, abs)}: ${h}`);
    }
  };
  walk(dir);
  return out;
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const dist = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'dist');
  if (!existsSync(dist)) {
    console.error('scan-secrets: dist/ not found');
    process.exit(1);
  }
  const hits = scanDir(dist);
  if (hits.length) {
    console.error('scan-secrets: FAILED, secret-shaped values in dist/:\n  ' + hits.join('\n  '));
    process.exit(1);
  }
  console.log('scan-secrets: OK');
}
