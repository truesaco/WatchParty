// POST /api/agent-chat {agentId, messages}: one streamed chat turn (SSE, 60 s, doc 06 §3).
// Order: requireAdmin -> D20 disabled check (no ANTHROPIC_API_KEY -> 503, no quota, no Claude call)
// -> input -> agent + system prompt (server side only) -> quota (30/hour) -> stream.
// SSE lines: data: {"text":"..."} ... then data: {"done":true,"stop":"end_turn"|"refusal"|...}
// or data: {"error":"agent_unavailable"}. Raw API errors and keys never reach the browser.
import type { Config } from '@netlify/functions';
import { disabled, guarded, json, requireAdmin, supabaseAdmin } from './_shared/auth';
import { takeQuota } from './_shared/ratelimit';
import { getAgent, loadSystemPrompt, modelId, sanitizeMessages, streamMessage } from './_shared/claude';

// Served at /api/agent-chat by the /api/* rewrite in netlify.toml (a custom config.path was shadowed by the SPA rule).
export const config: Config = {};

export const handler = guarded(async (req) => {
  const { user } = await requireAdmin(req);
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return disabled(); // D20
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, { allow: 'POST' });

  let input: { agentId?: unknown; messages?: unknown };
  try {
    input = (await req.json()) as typeof input;
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const agent = getAgent(input?.agentId);
  if (!agent) return json({ error: 'unknown_agent' }, 404);
  const messages = sanitizeMessages(input.messages);
  if (!messages) return json({ error: 'bad_request' }, 400);
  const system = loadSystemPrompt(agent.id);
  if (!system) {
    console.error('agent-chat: system prompt not bundled for', agent.id);
    return json({ error: 'agent_unavailable' }, 503);
  }
  const db = supabaseAdmin();
  await takeQuota(db, user.id, 'chat');

  const model = modelId(agent.model);
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const send = (obj: unknown) => ctrl.enqueue(enc.encode(`data: ${JSON.stringify(obj)}\n\n`));
      const usage = { input_tokens: 0, output_tokens: 0 };
      try {
        let stop: unknown = null;
        const events = streamMessage(
          { fetch, apiKey },
          { model, system, messages, max_tokens: 8000, effort: 'low' },
          AbortSignal.timeout(55_000),
        );
        for await (const ev of events) {
          if (ev.type === 'content_block_delta') {
            const d = ev.delta as { type?: string; text?: string } | undefined;
            if (d?.type === 'text_delta' && typeof d.text === 'string') send({ text: d.text });
          } else if (ev.type === 'message_start') {
            const u = (ev.message as { usage?: { input_tokens?: number } } | undefined)?.usage;
            usage.input_tokens = u?.input_tokens ?? 0;
          } else if (ev.type === 'message_delta') {
            stop = (ev.delta as { stop_reason?: unknown } | undefined)?.stop_reason ?? null;
            usage.output_tokens = (ev.usage as { output_tokens?: number } | undefined)?.output_tokens ?? usage.output_tokens;
          } // ping and unknown events are ignored
        }
        send({ done: true, stop });
      } catch {
        console.error('agent-chat: stream failed');
        send({ error: 'agent_unavailable' });
      } finally {
        ctrl.close();
        try {
          await db.from('agent_audit').insert({
            actor: user.id, action: 'chat', agent_id: agent.id, model,
            input_tokens: usage.input_tokens, output_tokens: usage.output_tokens,
          });
        } catch {
          console.error('agent-chat: audit insert failed');
        }
      }
    },
  });
  return new Response(body, {
    headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' },
  });
});

export default handler;
