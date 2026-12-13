import { ForgotForm } from '../../components/AuthForms';
import { Page } from '../../components/Page';
import { t, useLang } from '../../lib/i18n';

export default function Forgot() {
  useLang();
  return (
    <Page title={t('auth.forgot.title')}>
      <ForgotForm />
    </Page>
  );
}
