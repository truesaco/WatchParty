import { LocationProvider } from 'preact-iso';
import { cleanup, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const authState = vi.hoisted(() => ({
  profile: { role: 'admin', roleKnown: true, viaGoogle: false, displayName: 'A', loading: false, error: false } as Record<string, unknown>,
}));
vi.mock('../../src/lib/auth', async (orig) => ({
  ...(await orig<typeof import('../../src/lib/auth')>()),
  useSession: () => ({ session: { user: { id: 'u1', email: 'a@example.com' } }, loading: false }),
  useProfile: () => authState.profile,
}));

// A thenable query builder: every method returns itself, awaiting it yields `result`.
function chain(result: unknown) {
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'order', 'limit', 'gte', 'insert', 'update', 'delete', 'maybeSingle', 'single']) q[m] = () => q;
  q.then = (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(result).then(ok, bad);
  return q;
}
vi.mock('../../src/lib/supabase', () => ({
  supabase: { from: () => chain({ data: [], error: null }), rpc: () => chain({ data: [], error: null }) },
}));

const { default: Admin } = await import('../../src/routes/admin/index');
const { default: Owner } = await import('../../src/routes/owner');
const { invalidateMatches } = await import('../../src/components/matchesData');

beforeEach(() => {
  invalidateMatches();
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ matches: [], updated_at: '2026-12-13T12:00:00.000Z' }), { status: 200 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const wrap = (el: preact.VNode) => render(<LocationProvider>{el}</LocationProvider>);

describe('Admin guard (D23)', () => {
  it('asks an admin with a password session to sign in with Google', async () => {
    authState.profile = { role: 'admin', roleKnown: true, viaGoogle: false, displayName: 'A', loading: false, error: false };
    wrap(<Admin />);
    expect(await screen.findByText('Sign in with Google to open admin pages')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Venues' })).toBeNull();
  });

  it('shows the page for admin + Google', async () => {
    authState.profile = { role: 'admin', roleKnown: true, viaGoogle: true, displayName: 'A', loading: false, error: false };
    wrap(<Admin />);
    expect(await screen.findByRole('button', { name: 'Venues' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Admin' })).toBeTruthy();
    expect(screen.queryByText('Sign in with Google to open admin pages')).toBeNull();
  });

  it('tells a non-admin this page is for admins', async () => {
    authState.profile = { role: 'fan', roleKnown: true, viaGoogle: true, displayName: 'F', loading: false, error: false };
    wrap(<Admin />);
    expect(await screen.findByText('This page is for admins.')).toBeTruthy();
  });
});

describe('Owner dashboard', () => {
  it('shows the create-venue form when the user has no venue', async () => {
    authState.profile = { role: 'fan', roleKnown: true, viaGoogle: false, displayName: 'F', loading: false, error: false };
    wrap(<Owner />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Create your venue' })).toBeTruthy();
    expect(screen.getByLabelText('Bar name')).toBeTruthy();
    expect(screen.getByLabelText('Street address')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Submit for review' })).toBeTruthy();
  });
});
