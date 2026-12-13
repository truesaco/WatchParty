import { CONTACT_HREF } from '../components/contact';
import { Page } from '../components/Page';
import { useSession } from '../lib/auth';
import { t, useLang } from '../lib/i18n';

export default function ForBars() {
  useLang();
  const { session } = useSession();
  return (
    <Page title={t('forBars.title')}>
      <p>{t('forBars.intro')}</p>
      <section class="stack" aria-labelledby="fb-free">
        <h2 class="title" id="fb-free">
          {t('forBars.free.title')}
        </h2>
        <ul>
          {[1, 2, 3].map((n) => (
            <li key={n}>{t(`forBars.free.${n}`)}</li>
          ))}
        </ul>
      </section>
      <section class="stack" aria-labelledby="fb-featured">
        <h2 class="title" id="fb-featured">
          {t('forBars.featured.title')}
        </h2>
        <p>{t('forBars.featured.body')}</p>
        <p class="headline">{CONTACT_HREF ? <a href={CONTACT_HREF}>{t('forBars.price')}</a> : t('forBars.price')}</p>
      </section>
      <section class="stack" aria-labelledby="fb-check">
        <h2 class="title" id="fb-check">
          {t('forBars.check.title')}
        </h2>
        <p>{t('forBars.check.body')}</p>
        <p class="footnote">{t('forBars.terms')}</p>
      </section>
      <a class="btn btn--primary btn--block" href={session ? '/owner' : '/auth/login?intent=list-bar'}>
        {t('forBars.cta')}
      </a>
    </Page>
  );
}
