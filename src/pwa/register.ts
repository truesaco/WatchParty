// Service worker registration (registerType 'autoUpdate', doc 04 §4). A new deploy's worker installs, skips waiting
// and takes over, and the page reloads once onto the new version. (It was 'prompt' until 2026-12-13: people never saw
// the Reload toast and kept getting the old version.) onNeedRefresh no longer fires in this mode; the toast stays
// as a harmless fallback.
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
