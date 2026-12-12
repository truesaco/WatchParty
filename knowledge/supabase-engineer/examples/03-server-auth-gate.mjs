// Example 3: verify the caller in a Netlify Function the way the supabase-js docs require:
// getUser(jwt) on the server (never trust getSession there), then check the role from the database.
// The Supabase client is injected, so this runs offline. In the real function:
//   import { createClient } from '@supabase/supabase-js'
//   const admin = createClient(Netlify.env.get('SUPABASE_URL'), Netlify.env.get('SUPABASE_SERVICE_ROLE_KEY'),
//                              { auth: { persistSession: false, autoRefreshToken: false } })
// Run: node knowledge/supabase-engineer/examples/03-server-auth-gate.mjs
import assert from 'node:assert/strict';

export async function requireRole(req, admin, allowed) {
  const auth = req.headers.get('authorization') ?? '';
  const jwt = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!jwt) return { ok: false, status: 401, error: 'missing token' };

  const { data: { user } = {}, error } = await admin.auth.getUser(jwt);   // validates the JWT with the Auth server
  if (error || !user) return { ok: false, status: 401, error: 'invalid token' };

  const { data: profile, error: pErr } = await admin
    .from('profiles').select('role').eq('id', user.id).single();            // role from the DB, not user_metadata
  if (pErr || !profile) return { ok: false, status: 403, error: 'no profile' };
  if (!allowed.includes(profile.role)) return { ok: false, status: 403, error: 'forbidden' };
  return { ok: true, user, role: profile.role };
}

// --- fake client with the same call shapes and { data, error } results ---
const users = { 'jwt-admin': { id: 'a1' }, 'jwt-owner': { id: 'o1' } };
const roles = { a1: 'admin', o1: 'owner' };
const fakeAdmin = {
  auth: { getUser: async (jwt) => (users[jwt] ? { data: { user: users[jwt] }, error: null } : { data: { user: null }, error: { message: 'invalid JWT' } }) },
  from: () => {
    const q = { _id: null,
      select() { return q; },
      eq(_col, v) { q._id = v; return q; },
      async single() { return roles[q._id] ? { data: { role: roles[q._id] }, error: null } : { data: null, error: { code: 'PGRST116' } }; } };
    return q;
  },
};
const req = (h) => new Request('https://example.test/api/admin-feature', { headers: h });

assert.deepEqual(await requireRole(req({}), fakeAdmin, ['admin']), { ok: false, status: 401, error: 'missing token' });
assert.equal((await requireRole(req({ authorization: 'Bearer forged' }), fakeAdmin, ['admin'])).status, 401);
assert.equal((await requireRole(req({ authorization: 'Bearer jwt-owner' }), fakeAdmin, ['admin'])).status, 403);
const ok = await requireRole(req({ authorization: 'Bearer jwt-admin' }), fakeAdmin, ['admin']);
assert.equal(ok.ok, true); assert.equal(ok.role, 'admin');
console.log('OK: 401 without/with bad token, 403 for owner, 200 path for admin');
