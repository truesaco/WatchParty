// "Deploys this month" (docs/09 §7 item 3, D16, D24). Same numbers Approve enforces (deploy_status()).
import { t } from '../../../lib/i18n';
import type { DeploysData } from './api';

/** `reasonId`: when Approve is otherwise on, the paused/unknown line is what Approve's aria-describedby points to. */
export function DeploysPanel({ deploys, reasonId }: { deploys: DeploysData | null; reasonId?: string }) {
  return (
    <section class="stack" aria-labelledby="deploys-title">
      <h2 class="title" id="deploys-title">
        {t('console.deploys.title')}
      </h2>
      {!deploys ? (
        <p class="banner banner--warn" id={reasonId}>
          {t('console.deploys.unknown')}
        </p>
      ) : (
        <div class={`meter${deploys.used >= deploys.stop_at ? ' meter--warn' : ''}`}>
          <p class="meter__label" id="deploys-left">
            {t('console.deploys.left', { left: Math.max(0, deploys.limit - deploys.used), limit: deploys.limit })}
          </p>
          <meter min={0} max={deploys.limit} value={deploys.used} high={deploys.stop_at} optimum={0} aria-labelledby="deploys-left" />
          <p class="footnote">{t('console.deploys.stop', { stop: deploys.stop_at })}</p>
          {deploys.source === 'approvals' && <p class="footnote">{t('console.deploys.approvalsOnly')}</p>}
          {(deploys.used >= deploys.stop_at || deploys.credits_over_80) && (
            <p class="banner banner--warn" id={reasonId}>
              {t('console.deploys.paused')}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
