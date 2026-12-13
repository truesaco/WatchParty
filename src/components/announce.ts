// One polite live region for the whole app (rendered by Header). Page changes and "Saved." style messages go through here.
export const ANNOUNCER_ID = 'wp-announcer';

export function announce(message: string): void {
  const el = typeof document === 'undefined' ? null : document.getElementById(ANNOUNCER_ID);
  if (!el) return;
  el.textContent = ''; // clear first so a repeated message is read again
  setTimeout(() => {
    el.textContent = message;
  }, 50);
}
