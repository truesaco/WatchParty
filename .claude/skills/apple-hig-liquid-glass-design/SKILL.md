---
name: apple-hig-liquid-glass-design
description: WatchParty's design language. Apple Human Interface Guidelines for flows, navigation and touch ergonomics, plus an Apple Liquid Glass-inspired visual system (translucent layered materials, depth, type scale, color, motion) delivered as CSS design tokens for a web PWA. Use for any UX flow, screen layout, component or visual design work.
---

# Apple HIG + Liquid Glass design for a web PWA

This is a web app inspired by Apple's design language. Do not copy Apple's trademarks, SF Symbols artwork or app icons. Use the system font stack (`-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif`) and an open icon set.

## UX (HIG) principles for WatchParty
- **Clarity, deference, depth.** Content (matches, bars) comes first, and chrome stays out of the way.
- **Navigation:** a bottom tab bar with at most 4 tabs (Matches · Bars · Saved (later) · Account; "Bars" opens with a city picker, "Near me" asks for location only after a tap, D25). Owners get an "My venue" tab after sign-in. Use push navigation for detail screens, with a large title that collapses on scroll. Use sheets for short tasks (filter by competition, the list-a-match form).
- **Core fan flow:** Matches (grouped by Eastern day, competition filter chips) → Match detail (teams, kickoff, "Bars showing this") → Venue card (Sound on/off label, special, Directions, Call). Reach directions in ≤ 3 taps from launch.
- **Owner flow:** Sign in → Create venue (name, address, pin on map, sound default) → "Pending approval" state → "We're showing this" from the match list → sound and special sheet.
- **Ergonomics:** primary actions in the bottom third (one thumb, in a crowded bar). Targets ≥ 44×44 pt. Destructive actions are confirmed.
- **States:** design empty ("No bars listed yet – are you a bar owner?"), loading (skeletons), offline (cached badge) and error states for every screen.

## Liquid Glass visual system (tokens as CSS variables)
- **Materials:** translucent layers for bars and sheets: `background: color-mix(in srgb, var(--surface) 62%, transparent); backdrop-filter: blur(24px) saturate(180%);` plus a 1 px inner highlight (`inset 0 1px 0 rgb(255 255 255 / .35)`) and a soft shadow for depth. **Content cards stay opaque** for legibility. Glass is for navigation and controls only.
- **Fallback:** if `backdrop-filter` is unsupported, or `prefers-reduced-transparency: reduce` is set, use a solid surface.
- **Color:** two themes with a header Day/Night switch (default = device setting, saved in `localStorage` `wp-theme`, applied before paint by `public/theme-init.js`). Night match: navy `#060A18` with blue/violet/orange stadium-light glows and faint pitch lines. Day match: `#F3F5FB` with the same glows, softer. Accent blue `#2563EB` (gradient to violet `#7C3AED` on primary buttons), gold for Featured. Brand mark: logo concept 4a (blue tile with a TV screen showing a pitch halfway line and centre circle; sources in `public/brand/`, icons via `scripts/make-icons.mjs`). Team logos sit on white tiles. Phone: floating glass tab bar; web (>=64rem): wide container and card grids. Semantic tokens: `--label`, `--label-2`, `--surface`, `--fill`, `--accent`, `--featured-*`, `--danger`.
- **Type scale:** Large Title 34 / Title 22 / Headline 17 semibold / Body 17 / Callout 16 / Footnote 13. Use `rem` units so Dynamic Type and zoom work.
- **Shape and space:** continuous-looking corners (16 px cards, 12 px controls, capsule chips), 8-pt spacing grid.
- **Motion:** spring-like 200–350 ms transitions for sheets and tab changes. **No motion** under `prefers-reduced-motion`.
- **Contrast over glass:** text on translucent material must still meet 4.5:1 against the worst-case background behind it. Test over the busiest match photo.

## Deliverables
Wren writes flows and wireframes in `docs/design/ux-*.md`. Sable writes the visual spec and `src/styles/tokens.css`. The frontend-engineer implements them. Both designers review the built screen against their spec.
