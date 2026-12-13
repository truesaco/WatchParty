// Per-admin quotas (doc 06 §6, D3, D6): atomic Supabase counter `bump_usage` (service role only).
// Netlify's own function rate-limit rules are not relied on (D3). Blobs are not atomic counters.
// Fails closed: if the counter cannot be read, the action is refused (503), never allowed.
import type { SupabaseClient } from '@supabase/supabase-js';
import { json, supabaseAdmin } from './auth';

export type QuotaKind = 'chat' | 'job' | 'approve';
export const LIMITS: Record<QuotaKind, { max: number; window: 'hour' | 'day' }> = {
  chat: { max: 30, window: 'hour' },
  job: { max: 10, window: 'day' },
  approve: { max: 20, window: 'day' },
};

const ET = 'America/New_York';

/** Offset of America/New_York from UTC at instant `ms`, in ms (negative: -5 h or -4 h). */
function easternOffsetMs(ms: number): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: ET, timeZoneName: 'longOffset' }).formatToParts(new Date(ms));
  const tz = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT-05:00';
  const m = /GMT([+-])(\d{2}):?(\d{2})?/.exec(tz);
  if (!m) return -5 * 3600_000;
  const sign = m[1] === '-' ? -1 : 1;
  return sign * (Number(m[2]) * 3600_000 + Number(m[3] ?? 0) * 60_000);
}

/** Start of the window as an ISO instant: the UTC hour (chat) or midnight Eastern (jobs, approvals). */
export function windowStart(kind: QuotaKind, now: Date): string {
  if (LIMITS[kind].window === 'hour') {
    const d = new Date(now);
    d.setUTCMinutes(0, 0, 0);
    return d.toISOString();
  }
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: ET, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const [y, mo, d] = ymd.split('-').map(Number);
  const localMidnightAsUtc = Date.UTC(y, mo - 1, d);
  // Two passes so a DST change on that day uses the offset in force at midnight.
  let guess = localMidnightAsUtc - easternOffsetMs(localMidnightAsUtc);
  guess = localMidnightAsUtc - easternOffsetMs(guess);
  return new Date(guess).toISOString();
}

/** Counts one use. Throws a 429 Response over the limit, a 503 Response if the counter is unavailable. */
export async function takeQuota(db: SupabaseClient, userId: string, kind: QuotaKind, now = new Date()): Promise<void> {
  let count: unknown = null;
  try {
    const { data, error } = await db.rpc('bump_usage', { p_user: userId, p_kind: kind, p_window: windowStart(kind, now) });
    if (!error) count = data;
  } catch {
    count = null;
  }
  if (typeof count !== 'number') throw json({ error: 'rate_limit_unavailable' }, 503);
  if (count > LIMITS[kind].max) throw json({ error: 'rate_limited' }, 429);
}

// ---------- deploy budget (D3, D16, D24) ----------
// Service-role deploy_status() (Rafa, migration 20261213000000): the same numbers for agent-list and Approve.
export interface DeployStatus {
  used: number;
  limit: number;
  stop_at: number;
  source: 'deploy_log' | 'approvals';
  credits_over_80: boolean;
}

/** Reads deploy_status() with the service role. null when unavailable (the UI says so; Approve fails closed). */
export async function readDeployStatus(): Promise<DeployStatus | null> {
  try {
    const { data, error } = await supabaseAdmin().rpc('deploy_status');
    if (error || !data || typeof data !== 'object') return null;
    const d = data as Record<string, unknown>;
    if (typeof d.used !== 'number' || typeof d.limit !== 'number' || typeof d.stop_at !== 'number') return null;
    return {
      used: d.used,
      limit: d.limit,
      stop_at: Math.min(d.stop_at, 8), // D16: never later than 8
      source: d.source === 'deploy_log' ? 'deploy_log' : 'approvals',
      credits_over_80: d.credits_over_80 === true,
    };
  } catch {
    return null;
  }
}
