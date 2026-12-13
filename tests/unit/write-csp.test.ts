import { describe, expect, it } from 'vitest';
import { csp, headersFile, supabaseOrigin } from '../../scripts/write-csp.mjs';

const REF = 'https://abcdefghijklmnopqrst.supabase.co';

describe('write-csp: fail closed', () => {
  it('accepts a project URL (with or without trailing slash)', () => {
    expect(supabaseOrigin(REF, { onNetlify: true })).toBe(REF);
    expect(supabaseOrigin(REF + '/', { onNetlify: true })).toBe(REF);
  });

  it('accepts the local stack only off Netlify', () => {
    expect(supabaseOrigin('http://127.0.0.1:54321', { onNetlify: false })).toBe('http://127.0.0.1:54321');
    expect(() => supabaseOrigin('http://127.0.0.1:54321', { onNetlify: true })).toThrow();
  });

  it.each([
    undefined,
    '',
    'not a url',
    'http://example.com',
    'http://abcdefghijklmnopqrst.supabase.co', // http
    'https://*.supabase.co',
    'https://supabase.co',
    'https://evil.com/.supabase.co',
    'https://abc.supabase.co.evil.com',
    'https://abc.supabase.co:8443',
    'https://user:pw@abc.supabase.co',
    'https://abc.supabase.co/rest/v1',
    'https://abc.supabase.co?x=1',
    'http://localhost:54321',
    'http://127.0.0.1:5432',
  ])('rejects %s', (v) => {
    expect(() => supabaseOrigin(v as string, { onNetlify: false })).toThrow();
  });

  it('never echoes the rejected value into the build log', () => {
    for (const v of ['sb_secret_shouldnotappear', 'https://sb_secret_shouldnotappear.example']) {
      expect(() => supabaseOrigin(v, { onNetlify: true })).toThrow(/^(?!.*shouldnotappear)/s);
    }
  });

  it('writes the doc 05 §5 policy with exactly one Supabase host', () => {
    expect(csp(REF)).toBe(
      `default-src 'self'; img-src 'self' https://r2.thesportsdb.com ${REF} data:; connect-src 'self' ${REF}; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'`,
    );
    const h = headersFile(REF);
    expect(h).not.toContain('*.supabase.co');
    expect(h).toMatch(/\/auth\/\*\n {2}Cache-Control: no-store\n {2}Referrer-Policy: no-referrer/);
    expect(h).toMatch(/\/sw\.js\n {2}Cache-Control: no-cache/);
    expect(h).toContain('Permissions-Policy: geolocation=(self), camera=(), microphone=()');
  });
});
