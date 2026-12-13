// Header (sticky glass), skip link, offline banner and the global polite announcer.
import { useLocation } from 'preact-iso';
import { useProfile, useSession } from '../lib/auth';
import { t, useLang } from '../lib/i18n';
import { ANNOUNCER_ID } from './announce';
import { useOnline } from './online';
import { LangToggle } from './Footer';
import { useTheme } from '../lib/theme';

type IconName = 'matches' | 'bars' | 'venue' | 'admin' | 'account';

/** SF Symbols-like outline icons (24px grid), decorative: the text label is always shown. */
const ICONS: Record<IconName, string> = {
  // soccer ball
  matches: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4.2 3.1 2.25-1.18 3.65h-3.84L8.9 9.45 12 7.2ZM12 3v4.2M15.1 9.45l3.95-1.3M13.92 13.1l2.4 3.3M10.08 13.1l-2.4 3.3M8.9 9.45 4.95 8.15',
  // pint glass
  bars: 'M7 4h10l-1.2 15.1a1 1 0 0 1-1 .9H9.2a1 1 0 0 1-1-.9L7 4Zm.4 4.5h9.2',
  // storefront
  venue: 'M4 9.5 5.5 4h13L20 9.5M4 9.5c0 1.4 1.1 2.5 2.67 2.5S9.33 10.9 9.33 9.5c0 1.4 1.2 2.5 2.67 2.5s2.67-1.1 2.67-2.5c0 1.4 1.1 2.5 2.66 2.5S20 10.9 20 9.5M5.5 12v8h13v-8M10 20v-4.5h4V20',
  // shield
  admin: 'M12 3 5 6v5.5c0 4.3 3 8 7 9.5 4-1.5 7-5.2 7-9.5V6l-7-3Zm-3 9 2.2 2.2L15.5 10',
  // person
  account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8.5c.6-3.6 3.5-5.5 7-5.5s6.4 1.9 7 5.5',
};

function NavLink({ href, current, icon, children }: { href: string; current: boolean; icon: IconName; children: string }) {
  return (
    <a class="nav__link" href={href} aria-current={current ? 'page' : undefined}>
      <svg class="nav__icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d={ICONS[icon]} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <span class="nav__label">{children}</span>
    </a>
  );
}

/** Day/Night switch: icon button, 44px, label says what it will do. */
function ThemeToggle() {
  const [theme, toggle] = useTheme();
  const toLight = theme === 'dark';
  return (
    <button type="button" class="theme-toggle" onClick={toggle} aria-label={toLight ? t('theme.toLight') : t('theme.toDark')} title={toLight ? t('theme.toLight') : t('theme.toDark')}>
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        {toLight ? (
          <path d="M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0-13v2m0 14v2M4.2 4.2l1.4 1.4m12.8 12.8 1.4 1.4M3 12h2m14 0h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4" />
        ) : (
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
        )}
      </svg>
    </button>
  );
}

/** Brand mark (logo concept 4a, blue; source SVGs in public/brand/): a TV screen showing a pitch's halfway line
 *  and centre circle. Decorative; the wordmark next to it is the link text. */
function BrandMark() {
  return (
    <svg class="brand__mark" width="34" height="34" viewBox="0 0 512 512" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="wp-tile" x1="0" y1="0" x2="0" y2="512" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#3D6BFF" />
          <stop offset="1" stop-color="#2148E0" />
        </linearGradient>
        <radialGradient id="wp-shine" cx="120" cy="40" r="420" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#fff" stop-opacity=".18" />
          <stop offset="1" stop-color="#fff" stop-opacity="0" />
        </radialGradient>
      </defs>
      <rect width="512" height="512" rx="115" fill="url(#wp-tile)" />
      <rect width="512" height="512" rx="115" fill="url(#wp-shine)" />
      <rect x="112" y="144" width="288" height="188" rx="36" fill="#fff" fill-opacity=".12" stroke="#fff" stroke-width="26" />
      <g stroke="#fff" stroke-width="18" fill="none" stroke-linecap="round">
        <line x1="256" y1="150" x2="256" y2="326" />
        <circle cx="256" cy="238" r="48" />
      </g>
      <circle cx="256" cy="238" r="18" fill="#fff" />
      <rect x="206" y="362" width="100" height="24" rx="12" fill="#fff" />
    </svg>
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
            <BrandMark />
            <span class="brand__word">{t('app.name')}</span>
          </a>
          <LangToggle />
          <ThemeToggle />
          <nav class="nav" aria-label={t('nav.main')}>
            <NavLink icon="matches" href="/" current={path === '/' || path.startsWith('/match/')}>
              {t('nav.matches')}
            </NavLink>
            <NavLink icon="bars" href="/for-bars" current={path === '/for-bars'}>
              {t('nav.forBars')}
            </NavLink>
            {session && role === 'owner' && (
              <NavLink icon="venue" href="/owner" current={path === '/owner'}>
                {t('nav.myVenue')}
              </NavLink>
            )}
            {session && role === 'admin' && (
              <NavLink icon="admin" href="/admin" current={path.startsWith('/admin')}>
                {t('nav.admin')}
              </NavLink>
            )}
            {session ? (
              <NavLink icon="account" href="/account" current={path === '/account'}>
                {t('nav.account')}
              </NavLink>
            ) : (
              <NavLink icon="account" href={loginHref} current={path === '/auth/login'}>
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
