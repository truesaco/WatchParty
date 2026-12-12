// Example 2: the 30 s scheduled function only triggers the 15 min background function.
// Both handlers use the modern signature (Web Request -> Response). env and fetch are injected so this runs offline.
// Run: node knowledge/netlify-engineer/examples/02-scheduled-to-background.mjs
import assert from 'node:assert/strict';

// netlify/functions/refresh-matches.mts
export const scheduledConfig = { schedule: '0 */6 * * *' };            // every 6 h, UTC (D3)
export function makeScheduled({ env, fetch }) {
  return async (req) => {
    const { next_run } = await req.json();                               // body Netlify sends to scheduled functions
    const res = await fetch(`${env.URL}/.netlify/functions/refresh-matches-background`, {
      method: 'POST',
      headers: { 'x-internal-secret': env.INTERNAL_JOB_SECRET, 'content-type': 'application/json' },
      body: JSON.stringify({ reason: 'schedule', next_run }),
    });
    console.log('triggered background refresh:', res.status, 'next run', next_run);
    // scheduled functions return no body
  };
}

// netlify/functions/refresh-matches-background.mts  (the "-background" suffix makes Netlify answer 202 at once)
export function makeBackground({ env, refresh }) {
  return async (req) => {
    if (req.headers.get('x-internal-secret') !== env.INTERNAL_JOB_SECRET) return new Response('Forbidden', { status: 403 });
    await refresh();                                                       // ~36 calls x 2.1 s, upsert into Supabase
  };
}

const env = { URL: 'https://watchparty.example', INTERNAL_JOB_SECRET: 's3cret-for-test' };
let refreshed = 0;
const background = makeBackground({ env, refresh: async () => { refreshed++; } });
const calls = [];
const fakeFetch = async (url, init) => {
  calls.push(url);
  await background(new Request(url, init));                               // Netlify would return 202 to the caller
  return new Response(null, { status: 202 });
};
const scheduled = makeScheduled({ env, fetch: fakeFetch });
await scheduled(new Request('https://watchparty.example/.netlify/functions/refresh-matches', { method: 'POST', body: JSON.stringify({ next_run: '2026-12-12T18:00:00.000Z' }) }));
assert.deepEqual(calls, ['https://watchparty.example/.netlify/functions/refresh-matches-background']);
assert.equal(refreshed, 1);
const denied = await background(new Request('https://watchparty.example/.netlify/functions/refresh-matches-background', { method: 'POST' }));
assert.equal(denied.status, 403);
assert.equal(refreshed, 1);
console.log('OK: schedule -> background trigger works; background rejects callers without the internal secret');
