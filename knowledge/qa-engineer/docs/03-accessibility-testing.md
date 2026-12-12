# Accessibility testing with @axe-core/playwright

Source: https://playwright.dev/docs/accessibility-testing (source: https://github.com/microsoft/playwright/blob/main/docs/src/accessibility-testing-js.md)
Package README: https://github.com/dequelabs/axe-core-npm/blob/develop/packages/playwright/README.md
Retrieved: 2026-12-12

## What the docs say

- Install with `npm i -D @axe-core/playwright`. Then:
  `const results = await new AxeBuilder({ page }).analyze(); expect(results.violations).toEqual([]);`
- `AxeBuilder` is configured with a builder pattern:
  - `.include(selector)` and `.exclude(selector)` narrow the scan.
  - `.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])` limits it to WCAG rules.
  - `.disableRules([...])` turns individual rules off. Use it only with a documented reason.
- "`AxeBuilder.analyze()` will scan the page *in its current state*". To scan parts revealed by interaction (a menu, a sheet), open them first and then scan.
- The docs warn that automated scans find only some problems: "many accessibility problems can only be discovered through manual testing". Combine scans with manual checks such as VoiceOver/TalkBack and zoom.
- The docs suggest a test fixture that shares one AxeBuilder configuration across tests. They also suggest snapshotting violation fingerprints when you must accept known issues for now.

## What this means for WatchParty

- Scan each main screen in both projects (iPhone/WebKit and Android/Chromium): Matches, Match detail with the bar list, Bar detail, Owner dashboard, Agent Console. Scan with the tags `wcag2a wcag2aa wcag21a wcag21aa wcag22aa`.
- Scan again after opening the filter sheet and in dark mode (`emulateMedia`).
- A violation blocks done, unless there is a written waiver from the UX designer (Wren) that names the rule and the reason.
- Axe cannot judge contrast over translucent glass reliably, because it cannot see the blurred background. The UI designer's contrast examples cover that case. Also check it by hand on a real device.

## Verified gotcha (found by running examples/02-axe-scan.mjs, 2026-12-12)

`AxeBuilder.analyze()` throws "Please use browser.newContext()" when the page came from `browser.newPage()`. This happens because it opens helper pages in the page's context. In the Playwright test runner the `page` fixture already belongs to a context. In plain scripts, create the context yourself.
