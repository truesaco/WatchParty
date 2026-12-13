import { setLang, t, useLang } from '../lib/i18n';
import { CONTACT_HREF } from './contact';

/** Language switch, shown in the header (next to Day/Night) so it is always visible. Short visible labels (EN / ES);
 *  each button carries its language and a title with the full name. */
export function LangToggle() {
  const lang = useLang();
  return (
    <div class="segmented lang-switch" role="group" aria-label={t('lang.label')}>
      <button type="button" class="segmented__item" aria-pressed={lang === 'en'} lang="en" title={t('lang.en')} onClick={() => setLang('en')}>
        EN
      </button>
      <button type="button" class="segmented__item" aria-pressed={lang === 'es-US'} lang="es" title={t('lang.es')} onClick={() => setLang('es-US')}>
        ES
      </button>
    </div>
  );
}

export function Footer() {
  useLang();
  return (
    <footer class="app-footer glass">
      <nav class="app-footer__links" aria-label={t('footer.nav')}>
        <a href="/how-it-works">{t('footer.howItWorks')}</a>
        <a href="/for-bars">{t('footer.forBars')}</a>
        <a href="/resources">{t('footer.resources')}</a>
        {CONTACT_HREF && <a href={CONTACT_HREF}>{t('contact.cta')}</a>}
      </nav>
      <div class="app-footer__credit">
        <a href="https://www.thesportsdb.com" target="_blank" rel="noopener noreferrer" aria-label={t('footer.creditLabel')}>
          {t('footer.credit')}
        </a>
      </div>
    </footer>
  );
}
