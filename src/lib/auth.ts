// Auth helpers (doc 08, D22, D23). The UI checks here are convenience only:
// RLS and requireAdmin enforce everything on the server.
import { useEffect, useState } from 'preact/hooks';
import type { AuthError, Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

export type Role = 'fan' | 'owner' | 'admin';
export const MIN_PASSWORD_LENGTH = 12; // D22

// ---------- session store (one subscription for the whole app) ----------
interface SessionState {
  session: Session | null;
  loading: boolean;
}
let sessionState: SessionState = { session: null, loading: true };
const sessionListeners = new Set<(s: SessionState) => void>();
let started = false;

function setSessionState(s: SessionState) {
  sessionState = s;
  sessionListeners.forEach((fn) => fn(s));
}

function startSession() {
  if (started) return;
  started = true;
  supabase.auth.getSession().then(({ data }) => setSessionState({ session: data.session, loading: false }));
  supabase.auth.onAuthStateChange((_event, session) => setSessionState({ session, loading: false }));
}

export function useSession(): SessionState {
  startSession();
  const [s, set] = useState(sessionState);
  useEffect(() => {
    sessionListeners.add(set);
    set(sessionState);
    return () => void sessionListeners.delete(set);
  }, []);
  return s;
}

// ---------- profile (role + how this session signed in) ----------

/** True when the session's JWT `amr` contains an OAuth sign-in (Continue with Google). UI hint only. */
export function sessionViaGoogle(session: Session | null): boolean {
  if (!session) return false;
  try {
    const payload = session.access_token.split('.')[1] ?? '';
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const amr = (JSON.parse(json) as { amr?: Array<{ method?: string }> }).amr;
    return Array.isArray(amr) && amr.some((a) => a?.method === 'oauth');
  } catch {
    return false;
  }
}

export interface ProfileState {
  /** 'fan' until the real role is known (doc 08 §5: never show owner/admin screens before that). */
  role: Role;
  roleKnown: boolean;
  viaGoogle: boolean;
  displayName: string | null;
  loading: boolean;
  error: boolean;
}

const SIGNED_OUT: ProfileState = { role: 'fan', roleKnown: false, viaGoogle: false, displayName: null, loading: false, error: false };
const profileCache = new Map<string, Promise<{ role: Role; displayName: string | null }>>();

async function fetchProfile(userId: string): Promise<{ role: Role; displayName: string | null }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data, error } = await supabase.from('profiles').select('role, display_name').eq('id', userId).single();
    if (!error && data) return { role: data.role as Role, displayName: (data.display_name as string | null) ?? null };
  }
  throw new Error('profile_unavailable');
}

function loadProfile(userId: string) {
  let p = profileCache.get(userId);
  if (!p) {
    p = fetchProfile(userId);
    p.catch(() => profileCache.delete(userId));
    profileCache.set(userId, p);
  }
  return p;
}

const profileListeners = new Set<() => void>();

/** Call after the role may have changed (for example after creating a venue). */
export function refreshProfile(): void {
  profileCache.clear();
  profileListeners.forEach((fn) => fn());
}

export function useProfile(): ProfileState {
  const { session, loading: sessionLoading } = useSession();
  const userId = session?.user.id ?? null;
  const viaGoogle = sessionViaGoogle(session);
  const [state, setState] = useState<ProfileState>({ ...SIGNED_OUT, loading: true });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const fn = () => setVersion((v) => v + 1);
    profileListeners.add(fn);
    return () => void profileListeners.delete(fn);
  }, []);

  useEffect(() => {
    if (sessionLoading) return;
    if (!userId) {
      setState(SIGNED_OUT);
      return;
    }
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    loadProfile(userId).then(
      (p) => live && setState({ role: p.role, roleKnown: true, viaGoogle, displayName: p.displayName, loading: false, error: false }),
      () => live && setState({ ...SIGNED_OUT, viaGoogle, error: true }),
    );
    return () => {
      live = false;
    };
  }, [userId, sessionLoading, viaGoogle, version]);

  return state;
}

/** Admin UI needs role admin AND a Google session (D23). Otherwise show "Sign in with Google to open admin pages". */
export function canOpenAdmin(p: Pick<ProfileState, 'role' | 'roleKnown' | 'viaGoogle'>): boolean {
  return p.roleKnown && p.role === 'admin' && p.viaGoogle;
}

// ---------- returnTo (same-origin paths only, no open redirect) ----------
const RETURN_KEY = 'wp.returnTo';

const PROBE_ORIGIN = 'https://returnto.invalid';

/**
 * Same-origin path or '/'. Rejects `//host`, `/\host`, and any whitespace or control character anywhere,
 * because the URL parser strips tab/CR/LF (so `/\t/evil.example` would become `//evil.example`).
 * Then resolves it like the browser would: it must stay on our origin and outside /auth/.
 */
export function safeReturnPath(v: string | null | undefined): string {
  if (typeof v !== 'string' || v.length > 512 || !/^\/(?![/\\])/.test(v) || /[\s\x00-\x1f\x7f\\]/.test(v)) return '/';
  try {
    const u = new URL(v, PROBE_ORIGIN);
    if (u.origin !== PROBE_ORIGIN || /^\/auth(\/|$)/i.test(u.pathname)) return '/';
  } catch {
    return '/';
  }
  return v;
}

export function saveReturnTo(path: string): void {
  try {
    localStorage.setItem(RETURN_KEY, safeReturnPath(path));
  } catch {
    /* ignore */
  }
}

export function takeReturnTo(): string {
  try {
    const v = localStorage.getItem(RETURN_KEY);
    localStorage.removeItem(RETURN_KEY);
    return safeReturnPath(v);
  } catch {
    return '/';
  }
}

// ---------- email + password ----------
export function signIn(email: string, password: string) {
  return supabase.auth.signInWithPassword({ email, password });
}

/** New accounts are always `fan` (DB trigger). Only the display name goes in metadata, never a role. */
export function signUp(email: string, password: string, displayName?: string) {
  return supabase.auth.signUp({
    email,
    password,
    options: displayName ? { data: { full_name: displayName } } : undefined,
  });
}

/** Log out on this device. */
export function signOut() {
  return supabase.auth.signOut({ scope: 'local' });
}

// ---------- Google (PKCE through /auth/callback) ----------
export function signInWithGoogle(returnTo?: string) {
  if (returnTo) saveReturnTo(returnTo);
  return supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${location.origin}/auth/callback` },
  });
}

export type CallbackResult = { ok: true; returnTo: string } | { ok: false; error: 'cancelled' | 'failed' };

/** Run once on /auth/callback: exchanges ?code= for a session, then removes the query string. */
export async function completeOAuthCallback(): Promise<CallbackResult> {
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  const oauthError = params.get('error');
  history.replaceState(null, '', location.pathname);
  if (oauthError) return { ok: false, error: oauthError === 'access_denied' ? 'cancelled' : 'failed' };
  if (!code) return { ok: false, error: 'failed' };
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return { ok: false, error: 'failed' };
  return { ok: true, returnTo: takeReturnTo() };
}

// ---------- password reset (token_hash link, doc 08 §4.3–4.4) ----------
/** Always resolves the same way to the UI: show the neutral "If that email has an account…" message. */
export function requestPasswordReset(email: string) {
  return supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/auth/reset` });
}

export type ResetResult =
  | { ok: true }
  | { ok: false; stage: 'verify'; error: AuthError | null } // missing/expired/used link → expired state
  | { ok: false; stage: 'update'; error: AuthError }; // recovery session exists: keep the form, retry without verifying

/**
 * Submit handler for /auth/reset. Order (doc 08 §4.4): verifyOtp → updateUser → signOut others → strip query.
 * Pass `alreadyVerified: true` on a retry after an 'update' failure (the token is single-use).
 * Check MIN_PASSWORD_LENGTH on the client first, so a too-short password never uses the token.
 */
export async function completePasswordReset(
  tokenHash: string | null,
  password: string,
  alreadyVerified = false,
): Promise<ResetResult> {
  if (!alreadyVerified) {
    if (!tokenHash) return { ok: false, stage: 'verify', error: null };
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' });
    if (error) return { ok: false, stage: 'verify', error };
  }
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { ok: false, stage: 'update', error };
  await supabase.auth.signOut({ scope: 'others' });
  history.replaceState(null, '', location.pathname);
  return { ok: true };
}
