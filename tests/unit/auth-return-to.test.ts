// safeReturnPath: same-origin paths only, no open redirect (doc 08, security review wave 1).
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/supabase', () => ({ supabase: {} }));
const { safeReturnPath } = await import('../../src/lib/auth');

describe('safeReturnPath', () => {
  it('keeps ordinary same-origin paths', () => {
    expect(safeReturnPath('/')).toBe('/');
    expect(safeReturnPath('/matches/tsdb:123?city=Miami#venues')).toBe('/matches/tsdb:123?city=Miami#venues');
    expect(safeReturnPath('/admin/agents')).toBe('/admin/agents');
    expect(safeReturnPath('/author')).toBe('/author');
  });

  it('rejects other origins and protocol tricks', () => {
    for (const bad of [
      '//evil.example',
      '/\\evil.example',
      '/\t/evil.example',
      '/\n/evil.example',
      '/\r/evil.example',
      ' /x',
      'https://evil.example/',
      'javascript:alert(1)',
      'evil.example',
      '',
      null,
      undefined,
      '/' + 'a'.repeat(600),
    ]) {
      expect(safeReturnPath(bad as string | null | undefined)).toBe('/');
    }
  });

  it('never returns into /auth/', () => {
    for (const bad of ['/auth/callback', '/auth/reset?token_hash=x', '/AUTH/reset', '/./auth/reset', '/x/../auth/callback', '/auth']) {
      expect(safeReturnPath(bad)).toBe('/');
    }
  });
});
