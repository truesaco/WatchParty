import { Page } from '../components/Page';
import { t, useLang } from '../lib/i18n';

export default function HowItWorks() {
  useLang();
  return (
    <Page title={t('howItWorks.title')}>
      <section class="stack" aria-labelledby="hw-fans">
        <h2 class="title" id="hw-fans">
          {t('howItWorks.fans.title')}
        </h2>
        <ol class="stack">
          {[1, 2, 3].map((n) => (
            <li key={n}>{t(`howItWorks.fans.${n}`)}</li>
          ))}
        </ol>
      </section>
      <section class="stack" aria-labelledby="hw-owners">
        <h2 class="title" id="hw-owners">
          {t('howItWorks.owners.title')}
        </h2>
        <ol class="stack">
          {[1, 2, 3].map((n) => (
            <li key={n}>{t(`howItWorks.owners.${n}`)}</li>
          ))}
        </ol>
      </section>
      <div class="stack">
        <a class="btn btn--primary btn--block" href="/">
          {t('howItWorks.cta.fan')}
        </a>
        <a class="btn btn--secondary btn--block" href="/for-bars">
          {t('howItWorks.cta.owner')}
        </a>
      </div>
    </Page>
  );
}
