# Live regions, toggle buttons (aria-pressed) and prefers-reduced-motion

Sources:
- https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Guides/Live_regions (MDN source: https://github.com/mdn/content/blob/main/files/en-us/web/accessibility/aria/guides/live_regions/index.md)
- https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-pressed (MDN source: https://github.com/mdn/content/blob/main/files/en-us/web/accessibility/aria/reference/attributes/aria-pressed/index.md)
- https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion (MDN source: https://github.com/mdn/content/blob/main/files/en-us/web/css/reference/at-rules/@media/prefers-reduced-motion/index.md)
Retrieved: 2026-12-12

## Live regions

- "Normally, only `aria-live="polite"` is used." Polite waits until the user pauses.
- "`aria-live="assertive"` should only be used for time-sensitive/critical notifications".
- "Establish the live region before updating its content. Start with an empty live region" — the region must exist in the DOM before the text changes.
- `role="status"` and `role="log"`: "To maximize compatibility, add a redundant `aria-live="polite"`". Do not add `aria-live` to `role="alert"` (double announcements).
- `aria-atomic="true"` reads the whole region, not just the changed node.

WatchParty: one `<p role="status" aria-live="polite">` per screen for "12 bars found", "Offline — showing saved matches", "Saved".

## aria-pressed

- "Adding `aria-pressed` to an element with a role of `button` turns the button into a toggle button." Values `true`, `false`, `mixed`, undefined.
- "Do not change the contents of the label on a toggle when the state changes." `<button aria-pressed="false">Pause</button>`.
- First rule of ARIA: use a native element when one exists (a real `<button>`).

WatchParty: filter chips "Sound on", "Has specials", "Featured first" are `<button aria-pressed>` with a fixed label.

## prefers-reduced-motion

- Values `no-preference` and `reduce`.

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; }
}
```
(Common pattern; MDN documents the media feature, the rule body is ours.) Also avoid parallax/glass shimmer when `reduce` is set.
