// Secret for internal calls between our own functions (scheduled trigger -> background function).
// Uses INTERNAL_JOB_SECRET when it is set. Otherwise it derives one from SUPABASE_SERVICE_ROLE_KEY
// (HMAC-SHA256 with a fixed label), so the scheduled match refresh still works when only the Supabase
// variables exist. The derived value never leaves the server and does not reveal the service key.
// With neither variable set it returns undefined and every caller fails closed (401).
import { createHmac } from 'node:crypto';

export const DERIVE_LABEL = 'watchparty:internal-job:v1';

export function internalJobSecret(env: Record<string, string | undefined> = process.env): {
  secret: string | undefined;
  source: 'env' | 'derived' | 'missing';
} {
  const explicit = env.INTERNAL_JOB_SECRET?.trim();
  if (explicit) return { secret: explicit, source: 'env' };
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (serviceKey) return { secret: createHmac('sha256', serviceKey).update(DERIVE_LABEL).digest('hex'), source: 'derived' };
  return { secret: undefined, source: 'missing' };
}
