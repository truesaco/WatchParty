// D1/D7/D17/D23 architecture gate, run inside `npm run build`. Exit 1 on any violation.
//  - src/, public/, index.html: no server secret names, no TheSportsDB API, and no import.meta.env
//    other than VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY (Vite's built-in DEV/PROD/MODE/BASE_URL/SSR flags are allowed).
//  - no .github/workflows (D17), no second server (supabase/functions, Dockerfile).
//  - vite.config.* / vitest.config.* import nothing from src/ and never set envPrefix (D23 item 4, doc 05 §4).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLIENT_DIRS = ['src', 'public', 'index.html'];
const SECRET_NAMES = /\b(SUPABASE_SERVICE_ROLE_KEY|ANTHROPIC_API_KEY|GITHUB_TOKEN|INTERNAL_JOB_SECRET)\b|sb_secret_/;
const TSDB_API = /thesportsdb\.com\/api/i;
const ALLOWED_ENV = new Set(['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY', 'DEV', 'PROD', 'MODE', 'BASE_URL', 'SSR']);
const CONFIG_FILES = /^(vite|vitest)\.config\.(ts|mts|js|mjs|cts|cjs)$/;
const TEXT = /\.(tsx?|mts|jsx?|mjs|cjs|json|html|css|svg|webmanifest|txt|md)$/;

function walk(root, rel, out) {
  const abs = join(root, rel);
  if (!existsSync(abs)) return;
  if (statSync(abs).isDirectory()) {
    for (const f of readdirSync(abs)) if (f !== 'node_modules') walk(root, join(rel, f), out);
  } else if (TEXT.test(rel)) out.push(rel);
}

/** Bad uses of import.meta.env in one file's text: any member other than the allowed ones, or the bare object. */
export function envViolations(text) {
  const bad = [];
  const re = /import\.meta\.env(?:\s*\.\s*([A-Za-z_$][\w$]*)|\s*\[\s*['"`]([^'"`]+)['"`]\s*\])?/g;
  for (const m of text.matchAll(re)) {
    const name = m[1] ?? m[2];
    if (!name) bad.push('import.meta.env (whole object or dynamic key)');
    else if (!ALLOWED_ENV.has(name)) bad.push(`import.meta.env.${name}`);
  }
  return bad;
}

/** Returns a list of violations (strings); empty means clean. */
export function check(root) {
  const out = [];
  const files = [];
  for (const d of CLIENT_DIRS) walk(root, d, files);
  for (const f of files) {
    const text = readFileSync(join(root, f), 'utf8');
    if (SECRET_NAMES.test(text)) out.push(`D1 server secret referenced in client code: ${f}`);
    if (TSDB_API.test(text)) out.push(`D7 TheSportsDB API referenced in client code: ${f}`);
    for (const v of envViolations(text)) out.push(`D22 ${v} in client code: ${f} (only the two VITE_SUPABASE_* vars)`);
  }
  if (existsSync(join(root, '.github/workflows'))) out.push('D17 .github/workflows exists (no GitHub Actions in v1)');
  if (existsSync(join(root, 'supabase/functions'))) out.push('D1 supabase/functions exists (no second function platform)');
  if (existsSync(join(root, 'Dockerfile'))) out.push('D1 Dockerfile exists (no other servers)');
  for (const f of readdirSync(root)) {
    if (!CONFIG_FILES.test(f)) continue;
    const text = readFileSync(join(root, f), 'utf8');
    const specs = [...text.matchAll(/(?:from\s*|import\s*\(\s*|require\s*\(\s*|import\s+)['"`]([^'"`]+)['"`]/g)].map((m) => m[1]);
    for (const s of specs) if (/^(\.\/|\/)?src(\/|$)/.test(s) || /(^|\/)src\//.test(s)) out.push(`D23 ${f} imports from src/: ${s}`);
    if (/\benvPrefix\s*:/.test(text)) out.push(`doc 05 §4 ${f} sets envPrefix (only VITE_ may reach the bundle)`);
  }
  return out;
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const root = process.argv[2] ? resolve(process.argv[2]) : resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const v = check(root);
  if (v.length) {
    console.error('check-architecture: FAILED\n  ' + v.join('\n  '));
    process.exit(1);
  }
  console.log('check-architecture: OK');
}
