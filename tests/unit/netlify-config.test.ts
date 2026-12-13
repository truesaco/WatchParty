// Guards the function bundle layout in netlify.toml (doc 05 §2, wave 2 architecture review).
// Netlify concatenates [functions] and [functions."name"] included_files, so a global list would ship the
// agent system prompts and the source snapshot inside every function, the public /api/matches too.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const toml = readFileSync(new URL('../../netlify.toml', import.meta.url), 'utf8')
  .split('\n')
  .filter((l) => !l.trim().startsWith('#'))
  .join('\n');

/** Body of one [table] up to the next table header. */
function table(name: string): string | null {
  const start = toml.indexOf(`[${name}]`);
  if (start < 0) return null;
  const rest = toml.slice(start + name.length + 2);
  const next = rest.search(/^\s*\[/m);
  return next < 0 ? rest : rest.slice(0, next);
}

describe('netlify.toml function bundles', () => {
  it('has no global included_files', () => {
    expect(table('functions')).not.toBeNull();
    expect(table('functions')).not.toMatch(/included_files/);
  });

  it('ships the system prompts only to agent-chat and agent-job-background', () => {
    const matches = [...toml.matchAll(/\.claude\/agents\/\*\.md/g)];
    expect(matches).toHaveLength(2);
    expect(table('functions."agent-chat"')).toContain('".claude/agents/*.md"');
  });

  it('gives agent-job-background the prompts and the whole snapshot (_shared/jobs.ts SNAPSHOT_ROOTS)', () => {
    const body = table('functions."agent-job-background"') ?? '';
    for (const p of ['.claude/agents/*.md', 'src/**', 'public/**', 'docs/**', 'tests/**', 'index.html']) {
      expect(body).toContain(`"${p}"`);
    }
  });
});
