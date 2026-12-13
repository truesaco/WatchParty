// Route guards (docs/09 sections 5 and 6, doc 08 section 5). The UI only follows the database: RLS enforces everything.
import type { ComponentChildren } from 'preact';
import { canOpenAdmin, refreshProfile, useProfile, useSession } from '../lib/auth';
import { t, useLang } from '../lib/i18n';
import { GoogleButton, LoginForm } from './AuthForms';
import { Page } from './Page';
import { RetryButton, SkeletonList, StateBox } from './States';
import { useState } from 'preact/hooks';

/** A signed-out visit to a guarded URL shows the Log in screen at that URL, then continues there. */
export function LoginGate({ intro }: { intro?: string }) {
  useLang();
  return (
    <Page title={t('auth.login.title')}>
      <LoginForm stay intro={intro} />
    </Page>
  );
}

export function GuardSkeleton({ title }: { title: string }) {
  return (
    <Page title={title}>
      <SkeletonList count={3} />
    </Page>
  );
}

/**
 * Signed out -> Log in. Session or role still loading -> skeleton. Role read failed -> retry (never show owner or
 * admin screens until the role is known). Otherwise the children.
 */
export function SignedInGate({ title, intro, children }: { title: string; intro?: string; children: ComponentChildren }) {
  useLang();
  const { session, loading } = useSession();
  const profile = useProfile();
  if (loading) return <GuardSkeleton title={title} />;
  if (!session) return <LoginGate intro={intro} />;
  if (profile.loading) return <GuardSkeleton title={title} />;
  if (profile.error || !profile.roleKnown) {
    return (
      <Page title={title}>
        <StateBox kind="error" title={t('common.error')}>
          <RetryButton onClick={refreshProfile} />
        </StateBox>
      </Page>
    );
  }
  return <>{children}</>;
}

/** The five-step admin guard (docs/09 section 6, D23). Also usable by /admin/agents. */
export function AdminGuard({ children }: { children: ComponentChildren }) {
  useLang();
  const profile = useProfile();
  const [googleError, setGoogleError] = useState<string | null>(null);
  return (
    <SignedInGate title={t('admin.title')}>
      {profile.role !== 'admin' ? (
        <Page title={t('admin.title')}>
          <p>{t('admin.notAdmin')}</p>
          <a class="btn btn--primary" href="/">
            {t('nav.matches')}
          </a>
        </Page>
      ) : !canOpenAdmin(profile) ? (
        <Page title={t('admin.title')}>
          <p role="status">{t('auth.admin.needsGoogle')}</p>
          {googleError && (
            <p class="form-error" role="alert">
              {t(googleError)}
            </p>
          )}
          <GoogleButton returnTo={location.pathname} onError={setGoogleError} />
        </Page>
      ) : (
        <>{children}</>
      )}
    </SignedInGate>
  );
}
