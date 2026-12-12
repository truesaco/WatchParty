// Worked example: validate every .claude/agents/*.md and .claude/skills/*/SKILL.md
// against the documented format (docs/01, docs/02) plus WatchParty's rules.
// Run from the repo root: node knowledge/agent-builder/examples/01-validate-agents.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.argv[2] ?? new URL('../../..', import.meta.url).pathname;
const COLORS = new Set(['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'cyan']);
const MODELS = /^(sonnet|opus|haiku|fable|inherit|claude-[a-z0-9-]+)$/;
const errors = [];

function frontmatter(text, file) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) { errors.push(`${file}: no frontmatter`); return [{}, '']; }
  const fm = {}; let key = null;
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (kv) { key = kv[1]; fm[key] = kv[2].replace(/^"(.*)"$/, '$1'); if (kv[2] === '') fm[key] = []; }
    else if (/^\s+-\s+/.test(line) && Array.isArray(fm[key])) fm[key].push(line.replace(/^\s+-\s+/, '').trim());
  }
  return [fm, m[2]];
}

const skillsDir = join(ROOT, '.claude/skills');
const skills = new Set(readdirSync(skillsDir).filter(d => existsSync(join(skillsDir, d, 'SKILL.md'))));
for (const s of skills) {
  const f = join(skillsDir, s, 'SKILL.md'), t = readFileSync(f, 'utf8');
  const [fm] = frontmatter(t, f);
  if (!fm.description) errors.push(`${f}: missing description`);
  if (fm['disable-model-invocation'] === 'true') errors.push(`${f}: disable-model-invocation blocks preloading into agents`);
  if (t.split('\n').length > 500) errors.push(`${f}: over 500 lines`);
}

const agentsDir = join(ROOT, '.claude/agents');
const agents = readdirSync(agentsDir).filter(f => f.endsWith('.md'));
for (const a of agents) {
  const f = join(agentsDir, a), [fm, body] = frontmatter(readFileSync(f, 'utf8'), f);
  const name = fm.name;
  if (!name) errors.push(`${f}: missing name`);
  else if (name.includes(':') || name.length > 256) errors.push(`${f}: bad name`);
  if (!fm.description) errors.push(`${f}: missing description`);
  if (fm.model && !MODELS.test(fm.model)) errors.push(`${f}: unknown model ${fm.model}`);
  if (fm.color && !COLORS.has(fm.color)) errors.push(`${f}: bad color ${fm.color}`);
  const sk = Array.isArray(fm.skills) ? fm.skills : [];
  if (!sk.includes('watchparty-project-context')) errors.push(`${f}: must preload watchparty-project-context`);
  for (const s of sk) if (!skills.has(s)) errors.push(`${f}: unknown skill ${s}`);
  if (name !== 'orchestrator' && !/\bAgent\b/.test(fm.disallowedTools ?? '')) errors.push(`${f}: experts must disallow Agent`);
  if (!/^# .+/m.test(body) || !/\*\*Personality:\*\*/.test(body)) errors.push(`${f}: needs "# Name" and **Personality:** (D10)`);
  if (!/^## Before you answer/m.test(body)) errors.push(`${f}: missing "## Before you answer"`);
  if (name && !existsSync(join(ROOT, 'knowledge', name, 'docs')) ) errors.push(`${f}: knowledge/${name}/docs missing`);
  if (name && !existsSync(join(ROOT, 'knowledge', name, 'examples'))) errors.push(`${f}: knowledge/${name}/examples missing`);
}

if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log(`PASS ${agents.length} agents and ${skills.size} skills valid`);
