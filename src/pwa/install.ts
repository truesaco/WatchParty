// Install logic (doc 04 §3). Android/Chromium: keep the deferred beforeinstallprompt event.
// iPhone/iPad: no event exists, so we only explain Share -> Add to Home Screen.
// Never on the first visit; hidden when installed; hidden for 30 days after "Not now".
import { createStore } from './store';

interface InstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' } | void>;
}

const VISITS = 'wp.visits';
const DISMISSED = 'wp.installDismissedAt';
const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;

let deferred: InstallPromptEvent | null = null;
export const installState = createStore<'none' | 'android' | 'ios'>('none');

export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function isIOS(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, v: string): void {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* storage can be blocked */
  }
}

function eligible(): boolean {
  if (isStandalone()) return false;
  const at = Number(read(DISMISSED) ?? 0);
  if (at && Date.now() - at < THIRTY_DAYS) return false;
  return Number(read(VISITS) ?? 0) >= 2; // not on the first visit
}

function refresh(): void {
  if (!eligible()) return installState.set('none');
  if (deferred) return installState.set('android');
  installState.set(isIOS() ? 'ios' : 'none');
}

/** Call once at startup (before the app renders, so an early beforeinstallprompt is not missed). */
export function initInstall(): void {
  // Count one visit per browser session.
  try {
    if (!sessionStorage.getItem('wp.counted')) {
      sessionStorage.setItem('wp.counted', '1');
      write(VISITS, String(Number(read(VISITS) ?? 0) + 1));
    }
  } catch {
    /* ignore */
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    refresh();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installState.set('none');
  });
  refresh();
}

export async function promptInstall(): Promise<void> {
  const ev = deferred;
  if (!ev) return;
  deferred = null; // prompt() works once per event
  await ev.prompt();
  refresh();
}

export function dismissInstall(): void {
  write(DISMISSED, String(Date.now()));
  installState.set('none');
}
