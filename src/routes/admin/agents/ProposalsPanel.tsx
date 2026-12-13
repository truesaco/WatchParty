// Proposed changes (docs/09 §7 item 6). v1 has no proposals (no Claude key, D20): the empty text plus ONE
// example Approve button with aria-disabled + aria-describedby -> the approveOff banner, clicks ignored.
// Approve sends only a proposal ID (doc 06 §5); diffs are rendered as escaped text when proposals exist.
import { t } from '../../../lib/i18n';

export const APPROVE_OFF_ID = 'console-approve-off';

export function ProposalsPanel({ approveEnabled, budgetOk }: { approveEnabled: boolean; budgetOk: boolean }) {
  const off = !approveEnabled || !budgetOk;
  return (
    <section class="stack" aria-labelledby="proposals-title">
      <h2 class="title" id="proposals-title">
        {t('console.proposals.title')}
      </h2>
      <p class="muted">{t('console.proposals.empty')}</p>
      <div class="proposal">
        <p class="footnote">{t('console.approve.demo')}</p>
        <div class="proposal__actions">
          <button
            type="button"
            class="btn btn--primary"
            aria-disabled={off ? 'true' : undefined}
            aria-describedby={off ? APPROVE_OFF_ID : undefined}
            onClick={(e) => e.preventDefault() /* demo control: no proposal to approve */}
          >
            {t('console.approve')}
          </button>
        </div>
        <p class="footnote">{t('console.approve.note')}</p>
      </div>
    </section>
  );
}
