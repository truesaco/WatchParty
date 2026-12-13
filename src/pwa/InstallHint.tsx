// One-time install hint (doc 04 §3). Android: our own button. iOS: Share -> Add to Home Screen text.
import { t, useLang } from '../lib/i18n';
import { dismissInstall, installState, promptInstall } from './install';

export function InstallHint() {
  useLang();
  const state = installState.use();
  if (state === 'none') return null;
  return (
    <aside class="banner banner--info" aria-labelledby="install-title">
      <p class="banner__title" id="install-title">
        {state === 'ios' ? t('install.ios.title') : t('install.android.title')}
      </p>
      {state === 'ios' && <p>{t('install.ios.body')}</p>}
      <div class="row">
        {state === 'android' && (
          <button type="button" class="btn btn--primary btn--small" onClick={() => void promptInstall()}>
            {t('install.android.btn')}
          </button>
        )}
        <button type="button" class="btn btn--secondary btn--small" onClick={dismissInstall}>
          {t('install.dismiss')}
        </button>
      </div>
    </aside>
  );
}
