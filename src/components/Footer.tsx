import { setLang, t, useLang } from '../lib/i18n';
import { CONTACT_HREF } from './contact';

export function LangToggle() {
  const lang = useLang();
  return (
    <div class="segmented" role="group" aria-label={t('lang.label')}>
      <button type="button" class="segmented__item" aria-pressed={lang === 'en'} lang="en" onClick={() => setLang('en')}>
        {t('lang.en')}
      </button>
      <button type="button" class="segmented__item" aria-pressed={lang === 'es-US'} lang="es-US" onClick={() => setLang('es-US')}>
        {t('lang.es')}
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
      <div class="app-footer__credit">
        <LangToggle />
      </div>
    </footer>
  );
}
