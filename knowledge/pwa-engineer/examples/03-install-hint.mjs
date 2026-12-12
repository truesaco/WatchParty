// Example 3: choose the right install UI per platform (no beforeinstallprompt on iOS).
// Pure function, so it is unit-testable; the page calls it with real navigator/window values.
// Run: node knowledge/pwa-engineer/examples/03-install-hint.mjs
import assert from 'node:assert/strict';

export function installUi({ userAgent, maxTouchPoints = 0, standalone, hasInstallElement, hasNavigatorInstall, gotBeforeInstallPrompt }) {
  if (standalone) return 'none';                                        // already running installed
  const iOS = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1); // iPadOS reports Mac
  if (iOS) return 'ios-share-hint';                                     // "Tap Share, then Add to Home Screen"
  if (hasInstallElement) return 'install-element';                      // <install> (MDN: easiest)
  if (hasNavigatorInstall) return 'navigator-install';
  if (gotBeforeInstallPrompt) return 'beforeinstallprompt-button';      // fallback, Chrome/Edge/Samsung
  return 'none';                                                        // e.g. Firefox desktop: no install
}
// In the page: standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true

const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const ipad = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const pixel = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
assert.equal(installUi({ userAgent: iphone }), 'ios-share-hint');
assert.equal(installUi({ userAgent: ipad, maxTouchPoints: 5 }), 'ios-share-hint');
assert.equal(installUi({ userAgent: ipad, maxTouchPoints: 0 }), 'none');   // a real Mac
assert.equal(installUi({ userAgent: pixel, gotBeforeInstallPrompt: true }), 'beforeinstallprompt-button');
assert.equal(installUi({ userAgent: pixel, hasInstallElement: true, gotBeforeInstallPrompt: true }), 'install-element');
assert.equal(installUi({ userAgent: iphone, standalone: true }), 'none');
console.log('OK: install UI chosen correctly for iPhone, iPad, Mac, Android and installed mode');
