// Example 3: a streaming chat Netlify Function shape: Web Request in, SSE Response out.
// The Claude stream is injected; in production: client.messages.stream({...}) from @anthropic-ai/sdk.
// Run: node knowledge/agent-console-engineer/examples/03-chat-sse-function.mjs
import assert from 'node:assert/strict';

export function makeHandler({ stream, verifyAdmin }) {
  return async (req) => {
    if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
    if (!(await verifyAdmin(req))) return new Response('Unauthorized', { status: 401 });
    const { agent, messages } = await req.json();
    if (typeof agent !== 'string' || !Array.isArray(messages) || messages.length > 40) return new Response('Bad Request', { status: 400 });
    const enc = new TextEncoder();
    const body = new ReadableStream({
      async start(controller) {
        const send = (event, data) => controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        try {
          for await (const ev of stream({ agent, messages })) {
            if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') send('text', ev.delta.text);
            else if (ev.type === 'message_delta') send('stop', { stop_reason: ev.delta.stop_reason, usage: ev.usage });
          }                                                    // ping and unknown events are ignored
        } catch (e) {
          send('error', { message: 'The agent is unavailable. Try again.' }); // never forward raw errors or keys
        } finally { controller.close(); }
      },
    });
    return new Response(body, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' } });
  };
}
// export const config = { path: '/api/agent-chat' };   // in netlify/functions/agent-chat.mjs

async function* fakeStream() {
  yield { type: 'message_start', message: { content: [] } };
  yield { type: 'ping' };
  yield { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } };
  yield { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hi, I am ' } };
  yield { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Wren.' } };
  yield { type: 'content_block_stop', index: 0 };
  yield { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 5 } };
  yield { type: 'message_stop' };
}
const handler = makeHandler({ stream: fakeStream, verifyAdmin: async (req) => req.headers.get('authorization') === 'Bearer admin' });
const post = (auth, body) => new Request('https://x.test/api/agent-chat', { method: 'POST', headers: { authorization: auth }, body: JSON.stringify(body) });

assert.equal((await handler(post('Bearer nope', {}))).status, 401);
assert.equal((await handler(post('Bearer admin', { agent: 1 }))).status, 400);
const res = await handler(post('Bearer admin', { agent: 'ux-designer-apple-hig', messages: [{ role: 'user', content: 'hello' }] }));
assert.equal(res.headers.get('content-type'), 'text/event-stream');
const text = await res.text();
const events = text.trim().split('\n\n').map((b) => ({ event: b.match(/^event: (.*)$/m)[1], data: JSON.parse(b.match(/^data: (.*)$/m)[1]) }));
assert.deepEqual(events.filter((e) => e.event === 'text').map((e) => e.data).join(''), 'Hi, I am Wren.');
assert.equal(events.at(-1).data.stop_reason, 'end_turn');
console.log(text);
console.log('OK: auth gate, input validation and SSE forwarding of text_delta events');
