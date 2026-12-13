// D10: build generated/agents.json from .claude/agents/*.md.
// Frontmatter: name, model, description, skills. Body: first "# " heading (display name) and the
// "**Personality:**" line. Never copies the system prompt. Fails the build on a malformed file or unknown model.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MODELS = ['opus', 'sonnet', 'haiku'];

/** Minimal frontmatter reader for the shapes we use: `key: value`, `key: "quoted"`, and `key:` + `  - item` lists. */
function parseFrontmatter(text, file) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) throw new Error(`${file}: missing frontmatter`);
  const fm = {};
  let listKey = null;
  for (const line of m[1].split(/\r?\n/)) {
    const item = /^\s+-\s+(.*)$/.exec(line);
    if (item && listKey) {
      fm[listKey].push(unquote(item[1].trim()));
      continue;
    }
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (!kv) continue;
    const [, key, raw] = kv;
    if (raw === '') {
      fm[key] = [];
      listKey = key;
    } else {
      fm[key] = unquote(raw.trim());
      listKey = null;
    }
  }
  return { fm, body: m[2] };
}

function unquote(v) {
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) return JSON.parse(v);
  if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return v;
}

/** Parse one agent file into the public card. Throws on anything missing. */
export function parseAgent(text, file = 'agent') {
  const { fm, body } = parseFrontmatter(text, file);
  const heading = /^# (.+)$/m.exec(body)?.[1].trim();
  const personality = /^\*\*Personality:\*\*\s*(.+)$/m.exec(body)?.[1].trim();
  if (typeof fm.name !== 'string' || !/^[a-z0-9-]+$/.test(fm.name)) throw new Error(`${file}: bad or missing frontmatter name`);
  if (!MODELS.includes(fm.model)) throw new Error(`${file}: unknown model "${fm.model}" (allowed: ${MODELS.join(', ')})`);
  if (typeof fm.description !== 'string' || !fm.description) throw new Error(`${file}: missing description`);
  if (!heading) throw new Error(`${file}: missing "# Name" heading in the body (D10)`);
  if (!personality) throw new Error(`${file}: missing "**Personality:**" line in the body (D10)`);
  const skills = Array.isArray(fm.skills) ? fm.skills : [];
  const [name, ...rest] = heading.split(/\s+[—–-]\s+/);
  return {
    id: fm.name,
    name: name.trim(),
    role: rest.join(' — ').trim(),
    model: fm.model,
    description: fm.description,
    personality,
    skills,
  };
}

export function buildAgents(agentsDir) {
  const files = readdirSync(agentsDir).filter((f) => f.endsWith('.md')).sort();
  const agents = files.map((f) => parseAgent(readFileSync(join(agentsDir, f), 'utf8'), f));
  const ids = new Set();
  for (const a of agents) {
    if (ids.has(a.id)) throw new Error(`duplicate agent id ${a.id}`);
    ids.add(a.id);
  }
  return agents;
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  try {
    const agents = buildAgents(join(root, '.claude/agents'));
    const out = join(root, 'generated/agents.json');
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify({ agents }, null, 2) + '\n');
    console.log(`build-agents: wrote ${agents.length} agents to generated/agents.json`);
  } catch (e) {
    console.error(`build-agents: ${e.message}`);
    process.exit(1);
  }
}
