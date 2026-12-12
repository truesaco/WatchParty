# Typography and layout (Apple HIG)

Sources:
- https://developer.apple.com/design/human-interface-guidelines/typography (page data: https://developer.apple.com/tutorials/data/design/human-interface-guidelines/typography.json)
- https://developer.apple.com/design/human-interface-guidelines/layout (page data: https://developer.apple.com/tutorials/data/design/human-interface-guidelines/layout.json)
Retrieved: 2026-12-12

## Typography

| Platform | Default size | Minimum size |
|---|---|---|
| iOS, iPadOS | 17 pt | 11 pt |

- "In general, avoid light font weights ... prefer Regular, Medium, Semibold, or Bold ... avoid Ultralight, Thin, and Light".
- Use built-in text styles; "Using text styles with the system fonts also ensures support for Dynamic Type".
- Dynamic Type: "Make sure your app's layout adapts to all font sizes." "Keep text truncation to a minimum as font size increases." Accessibility page: "give people the option to enlarge text by at least 200 percent".
- Custom fonts must implement the same behaviors (Dynamic Type, Bold Text).

Web: `font: -apple-system-body` / `font-family: system-ui, -apple-system, "SF Pro Text", sans-serif`; sizes in `rem` from a 17px body (1.0625rem) so browser text zoom scales everything; minimum 11px (0.6875rem) for captions; weights 400–700 only.

## Layout

- "A safe area defines the area within a window that isn't covered on the edge by a hardware feature or another view ... like a toolbar, tab bar, or status bar. Respecting the safe area is essential".
- "Design a layout that adapts gracefully and consistently" across rotation, sizes and devices; account for "System features like the Dynamic Island".

Web: `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">` and pad bars with `env(safe-area-inset-top|bottom|left|right)`; the floating glass tab bar sits above `env(safe-area-inset-bottom)` (home indicator).
