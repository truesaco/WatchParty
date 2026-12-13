// Function auth gate (doc 06 §6 "Login gate", D22, D23). Every /api/agent-* function calls requireAdmin
// on EVERY request; the UI checks are advisory only.
//  1. `Authorization: Bearer <access token>`; missing or malformed -> 401.
//  2. Verify it with supabaseAdmin.auth.getUser(token) (asks Supabase Auth: also rejects deleted/banned users).
//     Never getSession() on the server, never decode a JWT before it is verified. Error or no user -> 401.
//  3. Role from public.profiles with the service-role client, never from the JWT or user_metadata, never cached.
//     No profile or a DB error -> 401 (fail closed).
//  4. requireAdmin: role 'admin' (else 403) AND a Google session (D23): the verified token's `amr` has
//     method 'oauth' and the user has a 'google' identity. A password session of an admin -> 403.
//  5. Every deny is `Cache-Control: no-store` with a generic body; no Supabase error text, no token.
// Reads env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (secret, Functions scope). URL (site origin, optional).
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

export type Role = 'fan' | 'owner' | 'admin';
export interface AuthedUser {
  user: User;
  role: Role;
  token: string;
}

export const NO_STORE = { 'cache-control': 'no-store' } as const;

/** JSON response, never cached (every agent-console response is per-user or admin-only). */
export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...NO_STORE, ...headers },
  });
}

export const deny = (status: 401 | 403): Response => json({ error: status === 401 ? 'unauthorized' : 'forbidden' }, status);

let adminClient: SupabaseClient | null = null;

/** Service-role client (bypasses RLS). Functions only. Throws a generic 500 when the env is missing. */
export function supabaseAdmin(): SupabaseClient {
  if (adminClient) return adminClient;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('auth: SUPABASE_URL or the service-role key is not set');
    throw json({ error: 'server_error' }, 500);
  }
  adminClient = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return adminClient;
}

/** Test hook: forget the cached client so a new mock is picked up. */
export function resetAuthClientForTests(): void {
  adminClient = null;
}

/**
 * Tokens travel in a header (no cookies), so classic CSRF does not apply; still reject a cross-origin
 * browser request (doc 06 §6). No Origin header (same-origin GET, server-to-server) is allowed.
 */
function originAllowed(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  try {
    if (origin === new URL(req.url).origin) return true;
  } catch {
    return false;
  }
  return !!process.env.URL && origin === process.env.URL;
}

const BEARER = /^Bearer ([A-Za-z0-9._-]{20,4096})$/;

export async function requireUser(req: Request): Promise<AuthedUser> {
  if (!originAllowed(req)) throw deny(403);
  const m = BEARER.exec(req.headers.get('authorization') ?? '');
  if (!m) throw deny(401);
  const token = m[1];
  const db = supabaseAdmin();
  let user: User | null = null;
  try {
    const { data, error } = await db.auth.getUser(token); // verified by Supabase Auth
    if (!error && data?.user) user = data.user;
  } catch {
    user = null;
  }
  if (!user) throw deny(401);
  let role: unknown = null;
  try {
    const { data, error } = await db.from('profiles').select('role').eq('id', user.id).single();
    if (!error && data) role = (data as { role?: unknown }).role;
  } catch {
    role = null;
  }
  if (role !== 'fan' && role !== 'owner' && role !== 'admin') throw deny(401); // fail closed
  return { user, role, token };
}

/** `amr` of a token that getUser() has ALREADY verified. Anything malformed -> no Google. */
export function sessionViaOAuth(verifiedToken: string): boolean {
  try {
    const payload = verifiedToken.split('.')[1];
    if (!payload) return false;
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { amr?: unknown };
    return Array.isArray(claims.amr) && claims.amr.some((a) => !!a && typeof a === 'object' && (a as { method?: unknown }).method === 'oauth');
  } catch {
    return false;
  }
}

export async function requireAdmin(req: Request): Promise<AuthedUser> {
  const u = await requireUser(req);
  if (u.role !== 'admin') throw deny(403);
  // D23 (F7): admin needs a Google session. Safe to decode only because getUser() verified the token above.
  const hasGoogleIdentity = (u.user.identities ?? []).some((i) => i?.provider === 'google');
  if (!sessionViaOAuth(u.token) || !hasGoogleIdentity) throw deny(403);
  return u;
}

/**
 * Wraps a handler: a thrown Response (deny, 429, 503) is returned as is; anything else becomes a generic
 * 500 with no error text (raw errors are logged by name only, never sent to the browser).
 */
export function guarded(handler: (req: Request) => Promise<Response>): (req: Request) => Promise<Response> {
  return async (req) => {
    try {
      return await handler(req);
    } catch (e) {
      if (e instanceof Response) return e;
      console.error('agent function error', e instanceof Error ? e.name : 'unknown');
      return json({ error: 'server_error' }, 500);
    }
  };
}

export const disabled = (): Response => json({ error: 'agent_console_disabled' }, 503);
