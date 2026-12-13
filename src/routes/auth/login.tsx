import { useLocation } from 'preact-iso';
import { LoginForm } from '../../components/AuthForms';
import { Page } from '../../components/Page';
import { t, useLang } from '../../lib/i18n';

export default function Login() {
  useLang();
  const { query } = useLocation();
  return (
    <Page title={t('auth.login.title')}>
      <LoginForm intro={query.intent === 'list-bar' ? t('auth.sheet.listBar') : undefined} />
    </Page>
  );
}
