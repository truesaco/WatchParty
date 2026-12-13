import { describe, expect, it } from 'vitest';
import { check, envViolations } from '../../scripts/check-architecture.mjs';

describe('check-architecture', () => {
  it('the repo itself is clean', () => {
    expect(check('.')).toEqual([]);
  });

  it('allows only the two VITE_SUPABASE vars and Vite built-in flags', () => {
    expect(envViolations('import.meta.env.VITE_SUPABASE_URL; import.meta.env.DEV')).toEqual([]);
    expect(envViolations('import.meta.env.VITE_SECRET')).toHaveLength(1);
    expect(envViolations('const e = import.meta.env;')).toHaveLength(1);
    expect(envViolations("import.meta.env['VITE_X']")).toHaveLength(1);
  });
});
