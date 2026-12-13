import { describe, expect, it } from 'vitest';
import { scanText } from '../../scripts/scan-secrets.mjs';

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (role: string) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: 'supabase', role })}.c2lnbmF0dXJlc2lnbmF0dXJl`;

describe('scan-secrets', () => {
  it('flags secret-shaped values', () => {
    expect(scanText(jwt('service_role'))).toEqual(['JWT with role service_role']);
    expect(scanText('sk-ant-api03-abcdefghijkl')).toHaveLength(1);
    expect(scanText('ghp_abcdefghijklmnopqrstuvwx')).toHaveLength(1);
    expect(scanText('github_pat_abcdefghijklmnopqrstuvwx')).toHaveLength(1);
    expect(scanText('sb_secret_abcdefghijk')).toHaveLength(1);
  });

  it('lets public values through', () => {
    expect(scanText('sb_publishable_abcdefghijk')).toEqual([]);
    expect(scanText(jwt('anon'))).toEqual([]);
  });
});
