// Claude Messages API over fetch (no SDK dependency), plus the agent cards and model allow-list.
// The key (ANTHROPIC_API_KEY) is passed in by the handler AFTER the D20 disabled check; it is never logged.
// Model ids: exact, no date suffix (agent-authoring-and-evals, doc 06 §1). The client never picks the model.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import agentsFile from '../../../generated/agents.json';

export const MODEL_IDS = {
  opus: 'claude-opus-5-5',
  sonnet: 'claude-sonnet-5-5',
  haiku: 'claude-haiku-5-5',
} as const;
export type ModelAlias = keyof typeof MODEL_IDS;
export const ALLOWED_MODELS: readonly string[] = Object.values(MODEL_IDS);

/** Alias (or an allow-listed full id) -> model id. Unknown or missing -> the default, opus (doc 06 §1). */
export function modelId(alias: unknown): string {
  if (typeof alias === 'string' && alias in MODEL_IDS) return MODEL_IDS[alias as ModelAlias];
  if (typeof alias === 'string' && ALLOWED_MODELS.includes(alias)) return alias;
  return MODEL_IDS.opus;
}

/** Public agent card, as written by scripts/build-agents.mjs (D10). No system prompt in it. */
export interface AgentCard {
  id: string;
  name: string;
  role: string;
  model: string;
  description: string;
  personality: string;
  skills: string[];
}

export function listAgents(): AgentCard[] {
  return (agentsFile as { agents: AgentCard[] }).agents;
}

export function getAgent(id: unknown): AgentCard | null {
  if (typeof id !== 'string' || !/^[a-z0-9-]{1,64}$/.test(id)) return null;
  return listAgents().find((a) => a.id === id) ?? null;
}

/**
 * System prompt = the agent file body (everything after the frontmatter). Read at runtime from the files
 * shipped with the function (`[functions] included_files` must contain `.claude/agents/*.md`). Server only.
 * Returns null when the file is not bundled: the caller refuses rather than chatting with no project rules.
 */
export function loadSystemPrompt(id: string, root = process.cwd()): string | null {
  if (!getAgent(id)) return null;
  try {
    const text = readFileSync(join(root, '.claude', 'agents', `${id}.md`), 'utf8');
    const m = /^---\r?\n[\s\S]*?\r?\n---\r?\n?([\s\S]*)$/.exec(text);
    const body = (m ? m[1] : '').trim();
    return body.length > 0 ? body : null;
  } catch {
    return null;
  }
}

// ---------- chat input ----------
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}
export const MAX_HISTORY = 30;
const MAX_MESSAGE_CHARS = 8000;

/** Keeps the last 30 well-formed text messages. Must end with a user turn (no assistant prefill). */
export function sanitizeMessages(raw: unknown): ChatMessage[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 200) return null;
  const out: ChatMessage[] = [];
  for (const m of raw) {
    if (!m || typeof m !== 'object') return null;
    const { role, content } = m as { role?: unknown; content?: unknown };
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') return null;
    if (content.length === 0 || content.length > MAX_MESSAGE_CHARS) return null;
    out.push({ role, content });
  }
  const last = out.slice(-MAX_HISTORY);
  while (last.length && last[0].role !== 'user') last.shift();
  if (!last.length || last[last.length - 1].role !== 'user') return null;
  return last;
}

// ---------- Messages API ----------
const API = 'https://api.anthropic.com/v1/messages';

export interface MessagesRequest {
  model: string;
  system: string;
  messages: unknown[];
  max_tokens: number;
  effort: 'low' | 'medium' | 'high';
  tools?: unknown[];
}

export interface ClaudeDeps {
  fetch: typeof fetch;
  apiKey: string;
}

export class ClaudeError extends Error {
  constructor(readonly status: number) {
    super(`claude ${status}`);
    this.name = 'ClaudeError';
  }
}

function body(req: MessagesRequest, stream: boolean): string {
  return JSON.stringify({
    model: req.model,
    max_tokens: req.max_tokens,
    // cache_control after the stable system prompt (and the tools, which come before it in the prefix).
    system: [{ type: 'text', text: req.system, cache_control: { type: 'ephemeral' } }],
    messages: req.messages,
    ...(req.tools ? { tools: req.tools, tool_choice: { type: 'auto' } } : {}), // never forced on Opus/Sonnet 5.5
    output_config: { effort: req.effort },
    fallbacks: 'default', // refusal fallback (beta header below)
    ...(stream ? { stream: true } : {}),
  });
}

function headers(apiKey: string): Record<string, string> {
  return {
    'x-api-key': apiKey,
    'anthropic-version': '2023-06-01',
    'anthropic-beta': 'server-side-fallback-2026-07-01',
    'content-type': 'application/json',
  };
}

export interface ClaudeMessage {
  content: Array<{ type: string; text?: string; id?: string; name?: string; input?: unknown }>;
  stop_reason: string | null;
  usage?: { input_tokens?: number; output_tokens?: number };
}

/** One non-streaming call (job loop). */
export async function createMessage(deps: ClaudeDeps, req: MessagesRequest, signal?: AbortSignal): Promise<ClaudeMessage> {
  const res = await deps.fetch(API, { method: 'POST', headers: headers(deps.apiKey), body: body(req, false), signal });
  if (!res.ok) throw new ClaudeError(res.status);
  return (await res.json()) as ClaudeMessage;
}

export interface StreamEvent {
  type: string;
  [k: string]: unknown;
}

/** Streaming call: yields parsed SSE events (`message_start`, `content_block_delta`, `message_delta`, ...). */
export async function* streamMessage(deps: ClaudeDeps, req: MessagesRequest, signal?: AbortSignal): AsyncGenerator<StreamEvent> {
  const res = await deps.fetch(API, { method: 'POST', headers: headers(deps.apiKey), body: body(req, true), signal });
  if (!res.ok || !res.body) throw new ClaudeError(res.status);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i).replace(/^\r?\n\r?\n/, '');
      const data = block
        .split(/\r?\n/)
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trimStart())
        .join('\n');
      if (!data) continue;
      let ev: StreamEvent;
      try {
        ev = JSON.parse(data) as StreamEvent;
      } catch {
        continue;
      }
      if (ev.type === 'error') throw new ClaudeError(529);
      yield ev;
    }
    if (done) return;
  }
}
