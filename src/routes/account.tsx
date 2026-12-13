// "/account" (docs/09 section 4, doc 08 section 4.5). Never flashes the signed-out state to a signed-in person.
import { useEffect, useState } from 'preact/hooks';
import { announce } from '../components/announce';
import { GoogleButton } from '../components/AuthForms';
import { LangToggle } from '../components/Footer';
import { initials } from '../components/format';
import { Page } from '../components/Page';
import { RetryButton, StateBox } from '../components/States';
import { refreshProfile, signOut, useProfile, useSession } from '../lib/auth';
import { t, useLang } from '../lib/i18n';
import { supabase } from '../lib/supabase';

type VenueStatus = 'pending' | 'approved' | 'hidden';

function useMyVenueStatus(userId: string | null, enabled: boolean): VenueStatus | null {
  const [status, setStatus] = useState<VenueStatus | null>(null);
  useEffect(() => {
    if (!userId || !enabled) return;
    let live = true;
    supabase
      .from('venues')
      .select('status')
      .eq('owner_id', userId)
      .order('created_at')
      .limit(1)
      .then(
        ({ data }) => live && setStatus(((data?.[0] as { status?: VenueStatus } | undefined)?.status ?? null) as VenueStatus | null),
        () => undefined,
      );
    return () => {
      live = false;
    };
  }, [userId, enabled]);
  return status;
}

const STATUS_KEY: Record<VenueStatus, string> = {
  pending: 'account.venue.pending',
  approved: 'account.venue.live',
  hidden: 'account.venue.hidden',
};

function signInMethods(user: { identities?: Array<{ provider: string }> | null; app_metadata?: { providers?: string[] } }): string {
  const providers = user.identities?.map((i) => i.provider) ?? user.app_metadata?.providers ?? [];
  const unique = [...new Set(providers)];
  unique.sort((a, b) => (a === 'email' ? -1 : b === 'email' ? 1 : 0));
  return unique.map((p) => (p === 'email' ? t('account.signIn.password') : p === 'google' ? t('account.signIn.google') : p)).join(', ');
}

export default function Account() {
  useLang();
  const { session, loading } = useSession();
  const profile = useProfile();
  const [loggedOut, setLoggedOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const venueStatus = useMyVenueStatus(session?.user.id ?? null, profile.roleKnown && profile.role === 'owner');

  async function logOut() {
    setError(null);
    const { error: e } = await signOut();
    if (e) return setError('err.generic');
    setLoggedOut(true);
    announce(t('status.loggedOut'));
  }

  if (loading || (session && profile.loading)) {
    return (
      <Page title={t('account.title')}>
        <div class="skeleton skeleton--card" aria-hidden="true" />
        <p role="status" class="muted">
          {t('common.loading')}
        </p>
      </Page>
    );
  }

  if (!session) {
    return (
      <Page title={t('account.title')}>
        {loggedOut && (
          <p role="status" class="banner banner--info">
            {t('status.loggedOut')}
          </p>
        )}
        <p>{t('account.signedOut.body')}</p>
        {error && (
          <p class="form-error" role="alert">
            {t(error)}
          </p>
        )}
        <div class="stack">
          <a class="btn btn--primary btn--block" href="/auth/login?intent=list-bar">
            {t('auth.listBar')}
          </a>
          <a class="btn btn--secondary btn--block" href="/auth/login">
            {t('auth.btn.login')}
          </a>
          <a class="btn btn--secondary btn--block" href="/auth/signup">
            {t('auth.btn.signup')}
          </a>
          <GoogleButton returnTo="/account" onError={setError} />
        </div>
        <section class="stack">
          <h2 class="headline">{t('lang.label')}</h2>
          <LangToggle />
        </section>
      </Page>
    );
  }

  const user = session.user;
  const email = user.email ?? '';
  const name = profile.displayName;
  const role = profile.roleKnown ? profile.role : 'fan';

  return (
    <Page title={t('account.title')}>
      <section class="row" aria-label={t('account.title')}>
        <span class="badge" aria-hidden="true">
          {initials(name, email)}
        </span>
        <div>
          {name && <p class="headline">{name}</p>}
          <p class="muted">{t('account.signedInAs', { email })}</p>
          {role !== 'fan' && <p class="footnote">{role === 'admin' ? t('account.role.admin') : t('account.role.owner')}</p>}
        </div>
      </section>

      {profile.error && (
        <StateBox kind="error" title={t('common.error')}>
          <RetryButton onClick={refreshProfile} />
        </StateBox>
      )}

      {role === 'fan' && !profile.error && (
        <section class="stack">
          <h2 class="headline">{t('account.createVenue.title')}</h2>
          <p class="muted">{t('account.createVenue.body')}</p>
          <a class="btn btn--primary btn--block" href="/owner">
            {t('account.createVenue.title')}
          </a>
        </section>
      )}
      {role === 'owner' && (
        <section class="stack">
          <h2 class="headline">{t('account.venue.row')}</h2>
          {venueStatus && <p>{t(STATUS_KEY[venueStatus])}</p>}
          <a class="btn btn--secondary btn--block" href="/owner">
            {t('account.venue.row')}
          </a>
        </section>
      )}
      {role === 'admin' && (
        <section class="stack">
          <h2 class="headline">{t('account.admin')}</h2>
          <a class="btn btn--secondary btn--block" href="/admin">
            {t('account.admin')}
          </a>
        </section>
      )}

      <section>
        <h2 class="headline">{t('account.signIn.title')}</h2>
        <p>{t('account.signIn.list', { methods: signInMethods(user) })}</p>
        <p class="footnote">
          <a href="/auth/forgot">{t('account.signIn.help')}</a>
        </p>
      </section>

      <section class="stack">
        <h2 class="headline">{t('lang.label')}</h2>
        <LangToggle />
      </section>

      {error && (
        <p class="form-error" role="alert">
          {t(error)}
        </p>
      )}
      <button
        type="button"
        class="btn btn--secondary"
        onClick={logOut}
      >
        {t('account.btn.logout')}
      </button>
    </Page>
  );
}
