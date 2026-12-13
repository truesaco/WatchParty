import { describe, it, expect } from 'vitest';
import { render } from 'preact';
import Resources from '../../src/routes/resources';

describe('Resources page', () => {
  it('links the repo, the agent team, the course guide and the API directory, each opening in a new tab safely', () => {
    const el = document.createElement('div');
    render(<Resources />, el);
    const hrefs = [...el.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('https://github.com/truesaco/WatchParty');
    expect(hrefs).toContain('https://github.com/truesaco/WatchParty/tree/main/.claude/agents');
    expect(hrefs).toContain('https://mcp-api.netlify.app/');
    expect(hrefs.some((h) => h?.startsWith('https://claude.ai/artifact/'))).toBe(true);
    for (const a of el.querySelectorAll('a[target="_blank"]')) expect(a.getAttribute('rel')).toContain('noopener');
  });
});
