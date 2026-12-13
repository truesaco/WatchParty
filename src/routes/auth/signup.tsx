import { useLocation } from 'preact-iso';
import { SignupForm } from '../../components/AuthForms';
import { Page } from '../../components/Page';
import { t, useLang } from '../../lib/i18n';

export default function Signup() {
  useLang();
  const { query } = useLocation();
  return (
    <Page title={t('auth.signup.title')}>
      {query.intent === 'list-bar' && <p class="muted">{t('auth.sheet.listBar')}</p>}
      <SignupForm />
    </Page>
  );
}
