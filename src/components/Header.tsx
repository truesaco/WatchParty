// Header (sticky glass), skip link, offline banner and the global polite announcer.
import { useLocation } from 'preact-iso';
import { useProfile, useSession } from '../lib/auth';
import { t, useLang } from '../lib/i18n';
import { ANNOUNCER_ID } from './announce';
import { useOnline } from './online';

function NavLink({ href, current, children }: { href: string; current: boolean; children: string }) {
  return (
    <a class="nav__link" href={href} aria-current={current ? 'page' : undefined}>
      {children}
    </a>
  );
}

export function Header() {
  useLang();
  const { path, url } = useLocation();
  const { session } = useSession();
  const profile = useProfile();
  const online = useOnline();
  const role = profile.roleKnown ? profile.role : 'fan';
  const loginHref = path.startsWith('/auth/') ? '/auth/login' : `/auth/login?returnTo=${encodeURIComponent(url)}`;

  return (
    <>
      <a class="skip-link" href="#main">
        {t('nav.skip')}
      </a>
      <header class="app-header glass">
        <div class="app-header__inner">
          <a class="brand" href="/">
            {t('app.name')}
          </a>
          <nav class="nav" aria-label={t('nav.main')}>
            <NavLink href="/" current={path === '/' || path.startsWith('/match/')}>
              {t('nav.matches')}
            </NavLink>
            <NavLink href="/for-bars" current={path === '/for-bars'}>
              {t('nav.forBars')}
            </NavLink>
            {session && role === 'owner' && (
              <NavLink href="/owner" current={path === '/owner'}>
                {t('nav.myVenue')}
              </NavLink>
            )}
            {session && role === 'admin' && (
              <NavLink href="/admin" current={path.startsWith('/admin')}>
                {t('nav.admin')}
              </NavLink>
            )}
            {session ? (
              <NavLink href="/account" current={path === '/account'}>
                {t('nav.account')}
              </NavLink>
            ) : (
              <NavLink href={loginHref} current={path === '/auth/login'}>
                {t('nav.login')}
              </NavLink>
            )}
          </nav>
        </div>
      </header>
      {!online && (
        <div class="container">
          <p class="banner banner--warn" role="status">
            {t('status.offline')}
          </p>
        </div>
      )}
      <div id={ANNOUNCER_ID} class="sr-only" role="status" aria-live="polite" />
    </>
  );
}
