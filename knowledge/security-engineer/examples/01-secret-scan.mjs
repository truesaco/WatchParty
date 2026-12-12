// Example 1: scan a build output (dist/) for secrets before deploy. CI runs: node secret-scan.mjs dist
// Patterns: Anthropic keys, GitHub tokens, Supabase secret keys, and JWTs whose payload says role=service_role.
// Run (self-test): node knowledge/security-engineer/examples/01-secret-scan.mjs
import assert from 'node:assert/strict';
import { readdir, readFile, mkdtemp, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const PATTERNS = [
  ['anthropic-key', /sk-ant-[A-Za-z0-9_-]{20,}/g],
  ['github-fine-grained-pat', /github_pat_[A-Za-z0-9_]{40,}/g],
  ['github-classic-token', /\bgh[pousr]_[A-Za-z0-9]{30,}/g],
  ['supabase-secret-key', /sb_secret_[A-Za-z0-9_-]{10,}/g],
  ['env-name-leak', /SUPABASE_SERVICE_ROLE_KEY|ANTHROPIC_API_KEY|GITHUB_TOKEN/g],
];
const JWT = /eyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}/g;

export function scanText(text) {
  const hits = [];
  for (const [name, re] of PATTERNS) for (const m of text.matchAll(re)) hits.push({ name, sample: m[0].slice(0, 12) + '…' });
  for (const m of text.matchAll(JWT)) {
    try {
      const payload = JSON.parse(Buffer.from(m[1], 'base64url').toString());
      if (payload.role === 'service_role') hits.push({ name: 'supabase-service-role-jwt', sample: m[0].slice(0, 12) + '…' });
    } catch { /* not a JWT */ }
  }
  return hits;
}

export async function scanDir(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile()) continue;
    const p = join(entry.parentPath ?? entry.path, entry.name);
    for (const h of scanText(await readFile(p, 'utf8'))) out.push({ file: p, ...h });
  }
  return out;
}

// --- self-test with fake values (never real keys) ---
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const fakeJwt = (role) => `eyJhbGciOiJIUzI1NiJ9.${b64({ iss: 'supabase', role })}.c2lnbmF0dXJlc2lnbmF0dXJl`;
const dir = await mkdtemp(join(tmpdir(), 'scan-'));
await mkdir(join(dir, 'assets'));
await writeFile(join(dir, 'assets', 'ok.js'), `const url="https://x.supabase.co";const key="${fakeJwt('anon')}";`);   // publishable/anon is fine
await writeFile(join(dir, 'assets', 'bad.js'), `const k="${fakeJwt('service_role')}";const a="sk-ant-api03-${'x'.repeat(30)}";`);
const hits = await scanDir(dir);
assert.deepEqual(hits.map((h) => h.name).sort(), ['anthropic-key', 'supabase-service-role-jwt']);
assert.ok(hits.every((h) => h.file.endsWith('bad.js')));
console.log(hits);
console.log('OK: scanner flags service_role JWTs and API keys, ignores the anon key');
// In CI: const found = await scanDir(process.argv[2]); if (found.length) { console.error(found); process.exit(1); }
