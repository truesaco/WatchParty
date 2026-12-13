// Test doubles for the agent-console functions: a fake supabase-js client (no network, no live project)
// and helpers for tokens, requests and a recording fetch. Values are placeholders, never real secrets.
import { vi } from 'vitest';

export interface Op {
  table: string;
  action: 'select' | 'insert' | 'update' | 'upsert' | 'delete';
  values?: unknown;
  filters: Array<[string, unknown]>;
}

export type TableHandler = (op: Op) => { data: unknown; error: unknown };
export type RpcHandler = (name: string, args: unknown) => { data: unknown; error: unknown };

export interface FakeUser {
  id: string;
  role: 'fan' | 'owner' | 'admin' | null;
  identities: Array<{ provider: string }>;
}

export function makeDb() {
  const state = {
    users: new Map<string, FakeUser>(),
    ops: [] as Op[],
    rpcs: [] as Array<{ name: string; args: unknown }>,
    table: (() => ({ data: null, error: null })) as TableHandler,
    rpc: ((name: string) =>
      name === 'bump_usage' ? { data: 1, error: null } : { data: null, error: { message: 'no' } }) as RpcHandler,
  };
  const from = (table: string) => {
    const op: Op = { table, action: 'select', filters: [] };
    const run = () => {
      state.ops.push(op);
      if (table === 'profiles' && op.action === 'select') {
        const id = op.filters.find(([k]) => k === 'id')?.[1] as string;
        const u = [...state.users.values()].find((x) => x.id === id);
        return u?.role ? { data: { role: u.role }, error: null } : { data: null, error: { code: 'PGRST116' } };
      }
      return state.table(op);
    };
    const chain: Record<string, unknown> = {
      select: () => chain,
      insert: (v: unknown) => ((op.action = 'insert'), (op.values = v), chain),
      update: (v: unknown) => ((op.action = 'update'), (op.values = v), chain),
      eq: (k: string, v: unknown) => (op.filters.push([k, v]), chain),
      order: () => chain,
      limit: () => chain,
      single: async () => run(),
      maybeSingle: async () => run(),
      then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(run()).then(res, rej),
    };
    return chain;
  };
  const client = {
    auth: {
      getUser: vi.fn(async (token: string) => {
        const u = state.users.get(token);
        return u ? { data: { user: { id: u.id, identities: u.identities } }, error: null } : { data: { user: null }, error: { message: 'bad jwt' } };
      }),
    },
    from: vi.fn(from),
    rpc: vi.fn(async (name: string, args: unknown) => {
      state.rpcs.push({ name, args });
      return state.rpc(name, args);
    }),
  };
  return { state, client };
}

/** Unsigned look-alike JWT (the fake getUser "verifies" it by lookup). */
export function token(amr: string[], sub = 'u'): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub, amr: amr.map((method) => ({ method, timestamp: 1 })) })}.fakesignature`;
}

export function req(path: string, init: { token?: string; method?: string; body?: unknown; headers?: Record<string, string> } = {}): Request {
  const headers: Record<string, string> = { ...(init.headers ?? {}) };
  if (init.token) headers.authorization = `Bearer ${init.token}`;
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  return new Request(`https://watchparty.test${path}`, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers,
    body: init.body === undefined ? undefined : typeof init.body === 'string' ? init.body : JSON.stringify(init.body),
  });
}

/** Registers the usual four callers and returns their tokens. */
export function seedUsers(db: ReturnType<typeof makeDb>) {
  const google = [{ provider: 'google' }];
  const t = {
    fan: token(['oauth'], 'fan'),
    adminPassword: token(['password'], 'admin'),
    adminGoogle: token(['oauth'], 'admin'),
    noProfile: token(['oauth'], 'ghost'),
  };
  db.state.users.set(t.fan, { id: '00000000-0000-4000-8000-00000000f001', role: 'fan', identities: google });
  db.state.users.set(t.adminPassword, { id: '00000000-0000-4000-8000-00000000a001', role: 'admin', identities: google });
  db.state.users.set(t.adminGoogle, { id: '00000000-0000-4000-8000-00000000a001', role: 'admin', identities: google });
  db.state.users.set(t.noProfile, { id: '00000000-0000-4000-8000-00000000d001', role: null, identities: google });
  return t;
}
