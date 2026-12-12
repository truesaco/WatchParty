// Worked example: an automated "no other servers" architecture check (D1, D7, D12).
// It scans source folders for the patterns that break the architecture:
//   - TheSportsDB called outside netlify/functions (browser/CI);
//   - server secrets referenced outside netlify/functions;
//   - a second backend (express/fastify server, Supabase Edge Functions, Dockerfile).
// Run: node 02-architecture-check.mjs [repoRoot]   (with no app code yet it self-tests on fixtures)
import { readdirSync, readFileSync, statSync, mkdtempSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';

const RULES = [
  { id: 'D7-thesportsdb-outside-functions', re: /thesportsdb\.com/i, allowed: p => p.startsWith('netlify/functions/') },
  { id: 'D12-secret-outside-functions', re: /SUPABASE_SERVICE_ROLE_KEY|ANTHROPIC_API_KEY|GITHUB_TOKEN|sb_secret_/, allowed: p => p.startsWith('netlify/functions/') },
  { id: 'D1-second-server', re: /\b(express|fastify|koa)\s*\(|app\.listen\(/, allowed: () => false },
];
const FORBIDDEN_PATHS = [/^supabase\/functions\//, /(^|\/)Dockerfile$/];
const SCAN = ['src', 'public', 'netlify', 'supabase', '.github', 'index.html'];

export function check(root) {
  const out = [];
  const walk = p => {
    const abs = join(root, p);
    if (!existsSync(abs)) return;
    if (statSync(abs).isDirectory()) { for (const f of readdirSync(abs)) if (f !== 'node_modules') walk(join(p, f)); return; }
    for (const fp of FORBIDDEN_PATHS) if (fp.test(p)) out.push(`D1-second-server: ${p}`);
    const text = readFileSync(abs, 'utf8');
    for (const r of RULES) if (r.re.test(text) && !r.allowed(p)) out.push(`${r.id}: ${p}`);
  };
  for (const s of SCAN) walk(s);
  return out;
}

// --- self-test on a good and a bad fixture tree ---
function tree(files) {
  const d = mkdtempSync(join(tmpdir(), 'arch-'));
  for (const [p, c] of Object.entries(files)) { mkdirSync(join(d, p, '..'), { recursive: true }); writeFileSync(join(d, p), c); }
  return d;
}
const good = tree({
  'src/matches.js': "import { createClient } from '@supabase/supabase-js'; export const q = s => s.from('matches').select('*');",
  'netlify/functions/refresh-matches.mjs': "fetch('https://www.thesportsdb.com/api/v1/json/123/eventsround.php'); process.env.SUPABASE_SERVICE_ROLE_KEY;",
});
const bad = tree({
  'src/live.js': "fetch('https://www.thesportsdb.com/api/v1/json/123/eventsnextleague.php?id=4328')",
  'src/admin.js': 'const k = import.meta.env.VITE_SUPABASE_SERVICE_ROLE_KEY',
  'supabase/functions/hello/index.ts': 'Deno.serve(() => new Response("hi"))',
  '.github/workflows/sync.yml': 'run: curl https://www.thesportsdb.com/api/v1/json/123/all_leagues.php',
});
assert.deepEqual(check(good), []);
const found = check(bad).sort();
assert.deepEqual(found, [
  'D1-second-server: supabase/functions/hello/index.ts',
  'D12-secret-outside-functions: src/admin.js',
  'D7-thesportsdb-outside-functions: .github/workflows/sync.yml',
  'D7-thesportsdb-outside-functions: src/live.js',
]);
console.log('PASS self-test: good tree clean; bad tree flags', found.length, 'violations');

const repo = process.argv[2];
if (repo) { const v = check(repo); console.log(v.length ? v.join('\n') : `PASS ${relative('.', repo) || '.'}: no architecture violations`); process.exit(v.length ? 1 : 0); }
