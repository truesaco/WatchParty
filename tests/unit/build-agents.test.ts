import { describe, expect, it } from 'vitest';
import { buildAgents, parseAgent } from '../../scripts/build-agents.mjs';

describe('build-agents on the real .claude/agents (D10)', () => {
  const agents = buildAgents('.claude/agents');

  it('finds all 14 agents', () => {
    expect(agents).toHaveLength(14);
  });

  it.each(agents.map((a) => [a.id, a] as const))('%s has a full public card', (_id, a) => {
    expect(a.name).toMatch(/^\S/);
    expect(['opus', 'sonnet', 'haiku']).toContain(a.model);
    expect(a.personality.length).toBeGreaterThan(10);
    expect(a.description.length).toBeGreaterThan(10);
    expect(a.skills).toContain('watchparty-project-context');
    expect(Object.keys(a).sort()).toEqual(['description', 'id', 'model', 'name', 'personality', 'role', 'skills']);
  });

  it('reads the display name from the body heading', () => {
    const ines = agents.find((a) => a.id === 'software-architect')!;
    expect(ines.name).toBe('Inés');
    expect(ines.role).toBe('Software architect');
  });

  it('fails on an unknown model or a missing personality', () => {
    const base = '---\nname: x\ndescription: "d"\nmodel: opus\n---\n# X — Y\n\n**Personality:** Calm and kind.\n';
    expect(parseAgent(base).id).toBe('x');
    expect(() => parseAgent(base.replace('model: opus', 'model: gpt'))).toThrow(/unknown model/);
    expect(() => parseAgent(base.replace(/\*\*Personality.*\n/, ''))).toThrow(/Personality/);
  });
});
