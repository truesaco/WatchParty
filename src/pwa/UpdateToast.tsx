// "New version available. Reload" (docs/09, i18n pwa.update / pwa.reload). Uses Sable's .toast.
import { t, useLang } from '../lib/i18n';
import { applyUpdate, updateReady } from './register';

export function UpdateToast() {
  useLang();
  const ready = updateReady.use();
  if (!ready) return null;
  return (
    <div class="toast" role="status">
      <span>{t('pwa.update')}</span>
      <span class="toast__actions">
        <button type="button" class="btn btn--primary btn--small" onClick={applyUpdate}>
          {t('pwa.reload')}
        </button>
      </span>
    </div>
  );
}
