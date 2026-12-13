// Service worker registration (registerType 'prompt', doc 04 §4). The new worker waits until the
// person taps Reload; only then do we skipWaiting and reload.
import { registerSW } from 'virtual:pwa-register';
import { createStore } from './store';

export const updateReady = createStore(false);
let updateSW: ((reload?: boolean) => Promise<void>) | undefined;

export function registerPwa(): void {
  if (!('serviceWorker' in navigator)) return;
  updateSW = registerSW({
    immediate: true,
    onNeedRefresh: () => updateReady.set(true),
    onRegisterError: () => {
      /* offline support is best effort; the app works without it */
    },
  });
}

export function applyUpdate(): void {
  void updateSW?.(true);
}

export function dismissUpdate(): void {
  updateReady.set(false);
}
