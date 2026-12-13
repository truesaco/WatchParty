// Log in, create account, forgot and reset content (doc 08). Used by the /auth/* routes and by the route guards,
// which show the same login form at the guarded URL ("full screen" shell; there is no sheet style in app.css).
import { useLocation } from 'preact-iso';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  MIN_PASSWORD_LENGTH,
  completePasswordReset,
  requestPasswordReset,
  safeReturnPath,
  signIn,
  signInWithGoogle,
  signUp,
  takeReturnTo,
} from '../lib/auth';
import { t } from '../lib/i18n';
import { announce } from './announce';
import { TextField } from './Fields';
import { isOnline } from './online';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface AuthErrorLike {
  status?: number;
  code?: string;
  name?: string;
  message?: string;
}

/** Maps a Supabase auth error to a message key. Never says which part of a login was wrong (doc 08 section 6). */
export function authErrorKey(e: AuthErrorLike, kind: 'login' | 'signup' | 'other'): string {
  if (!isOnline()) return 'err.offline';
  if (e.name === 'AuthRetryableFetchError' || e.status === 0 || /failed to fetch|network/i.test(e.message ?? '')) return 'err.network';
  if (e.status === 429 || /rate_limit/.test(e.code ?? '')) return 'err.rate';
  if (kind === 'signup') return e.code === 'weak_password' ? 'err.password.weak' : 'err.signup.failed';
  if (kind === 'login') return 'err.credentials';
  return 'err.generic';
}

const G_MARK = (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z" />
    <path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.1 1.4-4.9 2.3-8.2 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
  </svg>
);

export function GoogleButton({ returnTo, onError }: { returnTo?: string; onError: (key: string) => void }) {
  const [busy, setBusy] = useState(false);
  async function go() {
    if (!isOnline()) return onError('err.offline');
    setBusy(true);
    try {
      const { error } = await signInWithGoogle(returnTo);
      if (error) onError('err.google.failed');
    } catch {
      onError('err.google.failed');
    } finally {
      setBusy(false);
    }
  }
  return (
    <button type="button" class="btn btn--google btn--block" aria-busy={busy} disabled={busy} onClick={go}>
      {G_MARK}
      {t('auth.btn.google')}
    </button>
  );
}

function PasswordField(p: {
  id: string;
  label: string;
  value: string;
  onInput: (v: string) => void;
  autoComplete: 'current-password' | 'new-password';
  error?: string;
  hint?: string;
  inputRef?: import('preact').Ref<HTMLInputElement>;
}) {
  const [shown, setShown] = useState(false);
  return (
    <TextField
      {...p}
      type={shown ? 'text' : 'password'}
      after={
        <button type="button" class="btn btn--secondary btn--small" aria-pressed={shown} onClick={() => setShown(!shown)}>
          {t('auth.showPassword')}
        </button>
      }
    />
  );
}

function FormError({ messageKey, children }: { messageKey: string | null; children?: import('preact').ComponentChildren }) {
  if (!messageKey) return null;
  return (
    <div class="form-error" role="alert">
      <p>{t(messageKey)}</p>
      {children}
    </div>
  );
}

function afterAuth(stay: boolean | undefined, intent: string | null, returnTo: string | null, go: (u: string) => void) {
  announce(t('status.loggedIn'));
  if (stay) return;
  go(intent === 'list-bar' ? '/owner' : safeReturnPath(returnTo));
}

// ---------------------------------------------------------------- Log in
export function LoginForm({ stay, intro }: { stay?: boolean; intro?: string }) {
  const { query, route } = useLocation();
  const intent = query.intent ?? null;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(
    query.error === 'cancelled' ? 'err.google.cancelled' : query.error === 'failed' ? 'err.google.failed' : null,
  );
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passRef = useRef<HTMLInputElement>(null);
  const returnTo = stay ? location.pathname + location.search : (query.returnTo ?? null);

  async function submit(e: Event) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!email.trim()) next.email = t('err.email.required');
    else if (!EMAIL_RE.test(email.trim())) next.email = t('err.email.invalid');
    if (!password) next.password = t('err.password.required');
    setErrors(next);
    setFormError(null);
    if (next.email) return emailRef.current?.focus();
    if (next.password) return passRef.current?.focus();
    if (!isOnline()) return setFormError('err.offline');
    setBusy(true);
    try {
      const { error } = await signIn(email.trim(), password);
      if (error) setFormError(authErrorKey(error, 'login'));
      else afterAuth(stay, intent, returnTo, route);
    } catch {
      setFormError('err.network');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form class="stack" onSubmit={submit} noValidate>
      {intro && <p class="muted">{intro}</p>}
      <FormError messageKey={formError}>
        {formError === 'err.credentials' && <a href="/auth/forgot">{t('auth.forgot.title')}</a>}
      </FormError>
      <TextField id="login-email" label={t('auth.field.email')} type="email" inputMode="email" autoComplete="email" mailish value={email} onInput={setEmail} error={errors.email} inputRef={emailRef} />
      <PasswordField id="login-password" label={t('auth.field.password')} autoComplete="current-password" value={password} onInput={setPassword} error={errors.password} inputRef={passRef} />
      <a href="/auth/forgot">{t('auth.link.forgot')}</a>
      <button type="submit" class="btn btn--primary btn--block" aria-busy={busy} disabled={busy}>
        {busy ? t('status.loggingIn') : t('auth.btn.login')}
      </button>
      <p class="muted">
        {t('auth.or')}
      </p>
      <GoogleButton returnTo={returnTo ?? undefined} onError={setFormError} />
      <a href={`/auth/signup${location.search}`}>{t('auth.link.toSignup')}</a>
    </form>
  );
}

// ---------------------------------------------------------------- Create account
export function SignupForm() {
  const { query, route } = useLocation();
  const intent = query.intent ?? null;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passRef = useRef<HTMLInputElement>(null);

  async function submit(e: Event) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!email.trim()) next.email = t('err.email.required');
    else if (!EMAIL_RE.test(email.trim())) next.email = t('err.email.invalid');
    if (!password) next.password = t('err.password.required');
    else if (password.length < MIN_PASSWORD_LENGTH) next.password = t('err.password.short');
    setErrors(next);
    setFormError(null);
    if (next.email) return emailRef.current?.focus();
    if (next.password) return passRef.current?.focus();
    if (!isOnline()) return setFormError('err.offline');
    setBusy(true);
    try {
      const { data, error } = await signUp(email.trim(), password);
      if (error) {
        const key = authErrorKey(error, 'signup');
        if (key === 'err.password.weak') {
          setErrors({ password: t(key) });
          passRef.current?.focus();
        } else setFormError(key);
      } else if (!data.session) {
        setFormError('err.signup.failed'); // neutral: an existing email returns no session
      } else afterAuth(false, intent, query.returnTo ?? null, route);
    } catch {
      setFormError('err.network');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form class="stack" onSubmit={submit} noValidate>
      <FormError messageKey={formError}>
        {formError === 'err.signup.failed' && (
          <p>
            <a href="/auth/login">{t('auth.btn.login')}</a> · <a href="/auth/forgot">{t('auth.forgot.title')}</a>
          </p>
        )}
      </FormError>
      <TextField id="signup-email" label={t('auth.field.email')} type="email" inputMode="email" autoComplete="email" mailish value={email} onInput={setEmail} error={errors.email} inputRef={emailRef} />
      <PasswordField id="signup-password" label={t('auth.field.password')} autoComplete="new-password" hint={t('auth.hint.passwordMin')} value={password} onInput={setPassword} error={errors.password} inputRef={passRef} />
      <button type="submit" class="btn btn--primary btn--block" aria-busy={busy} disabled={busy}>
        {busy ? t('status.creating') : t('auth.btn.signup')}
      </button>
      <p class="muted">
        {t('auth.or')}
      </p>
      <GoogleButton returnTo={query.returnTo ?? (intent === 'list-bar' ? '/owner' : undefined)} onError={setFormError} />
      <a href={`/auth/login${location.search}`}>{t('auth.link.toLogin')}</a>
    </form>
  );
}

// ---------------------------------------------------------------- Forgot password (also the expired-link state)
const COOLDOWN_SECONDS = 30;

export function ForgotForm({ expired }: { expired?: boolean }) {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  async function send(e?: Event) {
    e?.preventDefault();
    setFormError(null);
    const value = email.trim();
    if (!value) {
      setError(t('err.email.required'));
      return emailRef.current?.focus();
    }
    if (!EMAIL_RE.test(value)) {
      setError(t('err.email.invalid'));
      return emailRef.current?.focus();
    }
    setError(undefined);
    if (!isOnline()) return setFormError('err.offline');
    setBusy(true);
    try {
      const { error: err } = await requestPasswordReset(value);
      // Same screen for any address: never reveal whether an account exists. Only rate limits and network errors show.
      if (err && (err.status === 429 || /rate_limit/.test(err.code ?? ''))) setFormError('err.rate');
      else if (err && (err.name === 'AuthRetryableFetchError' || err.status === 0)) setFormError('err.network');
      else {
        setSentTo(value);
        setWait(COOLDOWN_SECONDS);
        announce(t('auth.forgot.sent', { email: value }));
      }
    } catch {
      setFormError('err.network');
    } finally {
      setBusy(false);
    }
  }

  if (sentTo) {
    return (
      <div class="stack">
        <p role="status">{t('auth.forgot.sent', { email: sentTo })}</p>
        <p class="muted" role="status">
          {wait > 0 ? t('auth.forgot.wait', { seconds: wait }) : ''}
        </p>
        <button type="button" class="btn btn--secondary btn--block" disabled={wait > 0} onClick={() => send()}>
          {t('auth.btn.sendAgain')}
        </button>
        <a href="/auth/login">{t('auth.link.backToLogin')}</a>
      </div>
    );
  }
  return (
    <form class="stack" onSubmit={send} noValidate>
      <p class="muted">{expired ? t('auth.reset.expired.body') : t('auth.forgot.intro')}</p>
      <FormError messageKey={formError} />
      <TextField id="forgot-email" label={t('auth.field.email')} type="email" inputMode="email" autoComplete="email" mailish value={email} onInput={setEmail} error={error} inputRef={emailRef} />
      <button type="submit" class="btn btn--primary btn--block" aria-busy={busy} disabled={busy}>
        {busy ? t('status.sending') : expired ? t('auth.btn.sendNewLink') : t('auth.btn.sendLink')}
      </button>
      <a href="/auth/login">{t('auth.link.backToLogin')}</a>
    </form>
  );
}

// ---------------------------------------------------------------- Reset password (token_hash link, doc 08 section 4.4)
export function ResetForm({ onExpired }: { onExpired: () => void }) {
  const { route } = useLocation();
  // Read the token once. The page never uses it on load (email scanners), only on submit.
  const [tokenHash] = useState(() => new URLSearchParams(location.search).get('token_hash'));
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const passRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!tokenHash) onExpired();
  }, [tokenHash]);

  async function submit(e: Event) {
    e.preventDefault();
    setFormError(null);
    if (password.length < MIN_PASSWORD_LENGTH) {
      // Checked before the single-use token is touched, so the link still works.
      setError(t('err.password.short'));
      return passRef.current?.focus();
    }
    setError(undefined);
    if (!isOnline()) return setFormError('err.offline');
    setBusy(true);
    try {
      const res = await completePasswordReset(tokenHash, password, verified);
      if (res.ok) {
        announce(t('auth.reset.done'));
        const back = takeReturnTo();
        route(back === '/' ? '/account' : back);
      } else if (res.stage === 'verify') {
        setPassword('');
        if (res.error && authErrorKey(res.error, 'other') === 'err.network') setFormError('err.network');
        else onExpired();
      } else {
        setVerified(true); // recovery session exists: keep the form and retry without the token
        const key = authErrorKey(res.error, 'other');
        if (key === 'err.generic' || res.error.code === 'weak_password') {
          setError(t('err.password.weak'));
          passRef.current?.focus();
        } else setFormError(key);
      }
    } catch {
      setFormError('err.network');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form class="stack" onSubmit={submit} noValidate>
      <FormError messageKey={formError} />
      <PasswordField id="reset-password" label={t('auth.field.newPassword')} autoComplete="new-password" hint={t('auth.hint.passwordMin')} value={password} onInput={setPassword} error={error} inputRef={passRef} />
      <button type="submit" class="btn btn--primary btn--block" aria-busy={busy} disabled={busy}>
        {busy ? t('status.saving') : t('auth.btn.updatePassword')}
      </button>
    </form>
  );
}
