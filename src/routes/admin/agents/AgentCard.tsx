// One agent card (docs/09 §7 item 4). Every field is rendered as text, never HTML.
import { t } from '../../../lib/i18n';
import type { AgentCardData } from './api';

export function AgentCard({ agent }: { agent: AgentCardData }) {
  const skillsId = `skills-${agent.id}`;
  return (
    <li>
      <article class="agent-card" aria-labelledby={`agent-${agent.id}`}>
        <div class="agent-card__head">
          <h3 class="agent-card__name" id={`agent-${agent.id}`}>
            {agent.name}
          </h3>
          <span class="chip chip--model">{t('console.agent.model', { model: agent.model })}</span>
        </div>
        {agent.role && <p class="footnote muted">{agent.role}</p>}
        <p class="agent-card__personality">{agent.personality}</p>
        <p class="footnote">{agent.description}</p>
        {agent.skills.length > 0 && (
          <>
            <p class="footnote" id={skillsId}>
              <strong>{t('console.agent.skills')}</strong>
            </p>
            <ul class="agent-card__skills" aria-labelledby={skillsId} role="list">
              {agent.skills.map((s) => (
                <li key={s} class="chip chip--skill">
                  {s}
                </li>
              ))}
            </ul>
          </>
        )}
      </article>
    </li>
  );
}

export function AgentCardSkeletons() {
  return (
    <div class="stack" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} class="skeleton skeleton--card" />
      ))}
    </div>
  );
}
