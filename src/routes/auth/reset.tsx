// Network-only screen (never precached, doc 08 section 4.4). The token is used only when the form is submitted.
import { useState } from 'preact/hooks';
import { ForgotForm, ResetForm } from '../../components/AuthForms';
import { Page } from '../../components/Page';
import { t, useLang } from '../../lib/i18n';

export default function Reset() {
  useLang();
  const [expired, setExpired] = useState(false);
  return (
    <Page title={t('auth.reset.title')}>
      {expired ? (
        <>
          <h2 class="title">{t('auth.reset.expired.title')}</h2>
          <ForgotForm expired />
        </>
      ) : (
        <ResetForm onExpired={() => setExpired(true)} />
      )}
    </Page>
  );
}
