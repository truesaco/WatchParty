import { Page } from '../components/Page';
import { StateBox } from '../components/States';
import { t, useLang } from '../lib/i18n';

export default function NotFound() {
  useLang();
  return (
    <Page title={t('notFound.title')}>
      <StateBox kind="empty" body={t('notFound.body')}>
        <a class="btn btn--primary" href="/">
          {t('notFound.btn')}
        </a>
      </StateBox>
    </Page>
  );
}
