---
name: accessibility-and-localization
description: WCAG 2.2 AA accessibility and English/Spanish (es-US) localization rules for WatchParty. Semantics, labels, contrast (including over translucent glass), touch targets, focus, screen readers (VoiceOver, TalkBack), zoom, reduced motion, and i18n of strings, dates and distances. Use for any UI, copy or review work.
---

# Accessibility and localization (details: `docs/07-testing-and-accessibility.md` §3)

## Must-haves (WCAG 2.2 AA)
- Semantic HTML: one `<h1>` per screen, match cards as `<article>` with a heading, lists as lists, real `<button>`s and `<a>`s.
- **Never convey meaning by colour or icon alone.** "Sound on", "Sound off", "Featured" and "Demo" are text labels. The icons get `aria-hidden="true"`.
- Kickoff: `<time datetime="2026-12-13T14:00:00Z">Sun, Dec 13, 9:00 AM EST</time>`.
- Team badges: `alt=""` when the name is printed next to them.
- Link text says where it goes: "Directions to La Cancha Social (Demo), opens Maps".
- Contrast: text ≥ 4.5:1, large text and UI parts ≥ 3:1, including over glass materials (worst-case background).
- Targets ≥ 44×44 CSS px for primary actions (2.5.8 requires a minimum of 24).
- Visible `:focus-visible` rings. On route change, move focus to the new `<h1>` and announce it through an `aria-live="polite"` region.
- Forms: a `<label>` for every input, errors linked with `aria-describedby`, `autocomplete` attributes.
- Toggles: `<button aria-pressed>` or a checkbox, never a clickable `div`.
- Respect `prefers-reduced-motion`, `prefers-reduced-transparency` and `prefers-color-scheme`. Works at 320 px width and 200% zoom. Never `user-scalable=no`.
- Agent chat log: `role="log"`, `aria-live="polite"`, announced in sentence-sized chunks.

## Localization (en default, es-US from day one)
- All UI strings live in message files (`src/i18n/en.json`, `es-US.json`). No hard-coded copy in components.
- Dates and times: `Intl.DateTimeFormat(locale, { timeZone: 'America/New_York', … })`. No distances in v1 (D18). When "Bars near me" comes later: miles, through `Intl.NumberFormat(locale, { style: 'unit', unit: 'mile' })`.
- Set `<html lang>` when the language changes. Team and league names stay as the API gives them.
- Spanish copy: neutral Latin American Spanish, plain words (for example "Sonido activado" / "Sin sonido", "Destacado", "Cómo llegar").

## Manual checks before release
VoiceOver (iPhone Safari and the installed PWA), TalkBack (Android), keyboard-only for admin screens, 200% zoom, largest Dynamic Type.
