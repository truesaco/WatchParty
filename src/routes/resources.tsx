import { CONTACT_HREF } from '../components/contact';
import { Page } from '../components/Page';
import { t, useLang } from '../lib/i18n';

export default function Resources() {
  useLang();
  return (
    <Page title={t('resources.title')}>
      <section class="stack" aria-labelledby="r-data">
        <h2 class="title" id="r-data">
          {t('resources.data.title')}
        </h2>
        <p>{t('resources.data.body')}</p>
        <a href="https://www.thesportsdb.com" target="_blank" rel="noopener noreferrer">
          {t('resources.data.link')}
        </a>
      </section>
      <section class="stack" aria-labelledby="r-install">
        <h2 class="title" id="r-install">
          {t('resources.install.title')}
        </h2>
        <h3 class="headline">{t('resources.install.ios.title')}</h3>
        <ol>
          {[1, 2, 3, 4].map((n) => (
            <li key={n}>{t(`resources.install.ios.${n}`)}</li>
          ))}
        </ol>
        <h3 class="headline">{t('resources.install.android.title')}</h3>
        <ol>
          {[1, 2, 3].map((n) => (
            <li key={n}>{t(`resources.install.android.${n}`)}</li>
          ))}
        </ol>
      </section>
      <section class="stack" aria-labelledby="r-privacy">
        <h2 class="title" id="r-privacy">
          {t('resources.privacy.title')}
        </h2>
        <p>{t('resources.privacy.body')}</p>
      </section>
      <section class="stack" aria-labelledby="r-demo">
        <h2 class="title" id="r-demo">
          {t('resources.demo.title')}
        </h2>
        <p>{t('resources.demo.body')}</p>
      </section>
      <section class="stack" aria-labelledby="r-help">
        <h2 class="title" id="r-help">
          {t('resources.help.title')}
        </h2>
        <p>{t('resources.help.body')}</p>
        {CONTACT_HREF && <a href={CONTACT_HREF}>{t('contact.cta')}</a>}
      </section>
    </Page>
  );
}
