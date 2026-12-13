// Chat panel (docs/09 §7 item 5). Off state (features.chat false, D20): controls keep aria-disabled="true"
// (focusable, linked to the banner by aria-describedby), the textarea is readonly, and every click, change and
// submit is ignored in JS (wave 1 ruling 5). On state: one streamed turn at a time, shown as plain text.
import { useState } from 'preact/hooks';
import { t } from '../../../lib/i18n';
import { streamChat, type AgentCardData } from './api';

interface Msg {
  role: 'user' | 'assistant';
  content: string;
  who: string;
}

export const CHAT_OFF_ID = 'console-chat-off';

export function ChatPanel({ agents, enabled, token, onDisabled }: { agents: AgentCardData[]; enabled: boolean; token: string; onDisabled: () => void }) {
  const [agentId, setAgentId] = useState(agents[0]?.id ?? '');
  const [text, setText] = useState('');
  const [log, setLog] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const off = !enabled;
  const offProps = off ? { 'aria-disabled': 'true' as const, 'aria-describedby': CHAT_OFF_ID } : {};

  function onAgentChange(e: Event) {
    const el = e.currentTarget as HTMLSelectElement;
    if (off || busy) {
      el.value = agentId; // ignore keyboard changes while off
      return;
    }
    setAgentId(el.value);
    setLog([]);
  }

  async function onSubmit(e: Event) {
    e.preventDefault();
    if (off || busy) return;
    const content = text.trim();
    if (!content || !agentId) return;
    const agent = agents.find((a) => a.id === agentId);
    const history = [...log, { role: 'user' as const, content, who: t('console.chat.you') }];
    setLog([...history, { role: 'assistant', content: '', who: agent?.name ?? agentId }]);
    setText('');
    setBusy(true);
    setNote(null);
    let reply = '';
    try {
      for await (const ev of streamChat(token, agentId, history.map(({ role, content: c }) => ({ role, content: c })))) {
        if ('text' in ev) {
          reply += ev.text;
          setLog([...history, { role: 'assistant', content: reply, who: agent?.name ?? agentId }]);
        } else if ('error' in ev) {
          if (ev.error === 'agent_console_disabled') onDisabled(); // never an error: the banner explains (docs/09 §7)
          else setNote(t('console.chat.failed'));
        } else if (ev.done && ev.stop === 'refusal') setNote(t('console.chat.declined'));
      }
    } catch {
      setNote(t('console.chat.failed'));
    } finally {
      if (!reply) setLog(history);
      setBusy(false);
    }
  }

  return (
    <section class="stack" aria-labelledby="chat-title">
      <h2 class="title" id="chat-title">
        {t('console.chat.title')}
      </h2>
      <form class="chat" onSubmit={onSubmit} noValidate>
        <div class="chat__log" role="log" aria-live="polite" aria-label={t('console.chat.log')} tabIndex={0}>
          {log.length === 0 ? (
            <p class="chat__empty">{t('console.chat.empty')}</p>
          ) : (
            log.map((m, i) => (
              <div key={i} class={`chat__msg${m.role === 'user' ? ' chat__msg--user' : ''}`}>
                <span class="chat__who">{m.who}</span>
                {m.content}
              </div>
            ))
          )}
        </div>
        {note && (
          <p class="form-error" role="alert">
            {note}
          </p>
        )}
        <div class="chat__composer">
          <div class="field">
            <label class="field__label" for="chat-agent">
              {t('console.chat.agent')}
            </label>
            <select id="chat-agent" class="select" value={agentId} onChange={onAgentChange} {...offProps}>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div class="field">
            <label class="field__label" for="chat-text">
              {t('console.chat.label')}
            </label>
            <textarea
              id="chat-text"
              class="input"
              rows={3}
              maxLength={8000}
              readOnly={off}
              value={text}
              onInput={(e) => !off && setText(e.currentTarget.value)}
              {...offProps}
            />
          </div>
          <button
            type="submit"
            class="btn btn--primary btn--block"
            aria-busy={busy ? 'true' : undefined}
            onClick={(e) => off && e.preventDefault()}
            {...offProps}
          >
            {t('console.chat.send')}
          </button>
        </div>
      </form>
    </section>
  );
}
