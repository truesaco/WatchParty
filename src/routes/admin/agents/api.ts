// Browser side of the Agent Console. Sends only the session access token; the functions decide everything
// (doc 06 §6). No keys here: the browser only learns which features are on (booleans).
export interface AgentCardData {
  id: string;
  name: string;
  role: string;
  model: string;
  description: string;
  personality: string;
  skills: string[];
}
export interface DeploysData {
  used: number;
  limit: number;
  stop_at: number;
  source: 'deploy_log' | 'approvals';
  credits_over_80: boolean;
}
export interface AgentListData {
  agents: AgentCardData[];
  features: { chat: boolean; approve: boolean };
  deploys: DeploysData | null;
}

const auth = (token: string) => ({ authorization: `Bearer ${token}` });

export async function fetchAgentList(token: string, signal?: AbortSignal): Promise<AgentListData> {
  const res = await fetch('/api/agent-list', { headers: auth(token), cache: 'no-store', signal });
  if (!res.ok) throw new Error(`agent-list ${res.status}`);
  const body = (await res.json()) as AgentListData;
  if (!Array.isArray(body?.agents) || typeof body.features !== 'object') throw new Error('agent-list shape');
  return body;
}

export type ChatEvent = { text: string } | { done: true; stop: string | null } | { error: string };

/** One chat turn over SSE (fetch + ReadableStream, works on iPhone Safari). Yields parsed `data:` events. */
export async function* streamChat(
  token: string,
  agentId: string,
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  signal?: AbortSignal,
): AsyncGenerator<ChatEvent> {
  const res = await fetch('/api/agent-chat', {
    method: 'POST',
    headers: { ...auth(token), 'content-type': 'application/json' },
    body: JSON.stringify({ agentId, messages }),
    signal,
  });
  if (res.status === 503) {
    const b = (await res.json().catch(() => ({}))) as { error?: string };
    yield { error: b.error ?? 'unavailable' };
    return;
  }
  if (!res.ok || !res.body) {
    yield { error: 'unavailable' };
    return;
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 2);
      if (!line.startsWith('data:')) continue;
      try {
        yield JSON.parse(line.slice(5).trim()) as ChatEvent;
      } catch {
        /* ignore a malformed line */
      }
    }
    if (done) return;
  }
}
