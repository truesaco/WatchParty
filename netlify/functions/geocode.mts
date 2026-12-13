// POST /api/geocode {address, city} -> {found:true, lat, lng, attribution} | {found:false}  (D25)
// Owner or admin only. One Nominatim (OpenStreetMap) lookup when an owner saves a venue whose address or city
// changed, or that has no coordinates. Usage policy: at most 1 request per second, an identifying User-Agent
// (no email, no personal data), attribution "© OpenStreetMap contributors" shown by the caller.
// The address is user content: it is never logged. Reads env: URL (site origin, optional), SUPABASE_* (auth).
// Spacing is in memory (module level), so it holds per warm function instance, not across instances: this is
// a best-effort politeness limit, backed by the per-user cap below and owner-only access.
import type { Config } from '@netlify/functions';
import { guarded, json, requireUser } from './_shared/auth';

export const config: Config = {};

export const ATTRIBUTION = '© OpenStreetMap contributors';
const MAX_BODY = 1024;
const MAX_ADDRESS = 200;
const MAX_CITY = 80;
const TIMEOUT_MS = 5000;
const MIN_GAP_MS = 1100; // Nominatim policy is 1 request/second; keep a margin
const USER_MAX = 20; // per user per hour, per instance
const USER_WINDOW_MS = 3600_000;

let lastCall = 0;
let queue: Promise<void> = Promise.resolve();
const perUser = new Map<string, { start: number; n: number }>();

export function resetGeocodeForTests(): void {
  lastCall = 0;
  queue = Promise.resolve();
  perUser.clear();
}

/** Serialises calls and waits until MIN_GAP_MS has passed since the previous Nominatim request. */
function slot(): Promise<void> {
  const mine = queue.then(async () => {
    const wait = lastCall + MIN_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastCall = Date.now();
  });
  queue = mine.catch(() => undefined);
  return mine;
}

function overUserCap(userId: string): boolean {
  const now = Date.now();
  const e = perUser.get(userId);
  if (!e || now - e.start >= USER_WINDOW_MS) {
    perUser.set(userId, { start: now, n: 1 });
    return false;
  }
  e.n += 1;
  return e.n > USER_MAX;
}

function userAgent(): string {
  const site = (process.env.URL ?? '').trim();
  return site ? `WatchParty/1.0 (+${site})` : 'WatchParty/1.0';
}

const clean = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const s = v.replace(/\s+/g, ' ').trim();
  // eslint-disable-next-line no-control-regex
  return s.length >= 2 && s.length <= max && !/[\u0000-\u001f]/.test(s) ? s : null;
};

export const handler = guarded(async (req) => {
  const me = await requireUser(req);
  if (me.role !== 'owner' && me.role !== 'admin') return json({ error: 'forbidden' }, 403);
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, { allow: 'POST' });

  // Reject an oversized body before reading it (the length check below still covers chunked bodies).
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY) return json({ error: 'bad_request' }, 400);
  let text: string;
  try {
    text = await req.text();
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  if (text.length > MAX_BODY) return json({ error: 'bad_request' }, 400);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const b = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const address = clean(b.address, MAX_ADDRESS);
  const city = clean(b.city, MAX_CITY);
  if (!address || !city) return json({ error: 'bad_request' }, 400);

  if (overUserCap(me.user.id)) return json({ error: 'rate_limited' }, 429, { 'retry-after': '3600' });

  await slot();
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('limit', '1');
  url.searchParams.set('countrycodes', 'us');
  url.searchParams.set('q', `${address}, ${city}, FL`);

  let rows: unknown;
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': userAgent(), accept: 'application/json' },
      redirect: 'error', // fixed host only: never follow a redirect elsewhere
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return json({ error: 'upstream_error' }, 502);
    rows = await res.json();
  } catch {
    return json({ error: 'upstream_error' }, 502); // timeout, network or bad JSON; nothing logged
  }
  const first = Array.isArray(rows) ? (rows[0] as { lat?: unknown; lon?: unknown } | undefined) : undefined;
  const lat = Number(first?.lat);
  const lng = Number(first?.lon);
  if (!first || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return json({ found: false });
  }
  return json({ found: true, lat, lng, attribution: ATTRIBUTION });
});

export default handler;
