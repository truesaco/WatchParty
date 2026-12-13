// Return from Google (PKCE). Status only; the code is exchanged once, then the query string is removed.
import { useLocation } from 'preact-iso';
import { useEffect, useRef, useState } from 'preact/hooks';
import { announce } from '../../components/announce';
import { Page } from '../../components/Page';
import { completeOAuthCallback } from '../../lib/auth';
import { t, useLang } from '../../lib/i18n';

export default function Callback() {
  useLang();
  const { route } = useLocation();
  const started = useRef(false);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const timer = setTimeout(() => setSlow(true), 10_000);
    completeOAuthCallback().then(
      (res) => {
        clearTimeout(timer);
        if (res.ok) {
          announce(t('status.loggedIn'));
          route(res.returnTo, true);
        } else route(`/auth/login?error=${res.error}`, true);
      },
      () => {
        clearTimeout(timer);
        route('/auth/login?error=failed', true);
      },
    );
    return () => clearTimeout(timer);
  }, []);

  return (
    <Page title={t('auth.callback.title')}>
      <p role="status">{t('status.google')}</p>
      {slow && (
        <div class="stack">
          <p role="status">{t('status.slow')}</p>
          <a class="btn btn--primary" href="/auth/login">
            {t('auth.btn.tryAgain')}
          </a>
        </div>
      )}
    </Page>
  );
}
