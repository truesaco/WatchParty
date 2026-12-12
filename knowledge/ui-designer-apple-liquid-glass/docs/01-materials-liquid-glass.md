# Materials and Liquid Glass (Apple HIG)

Source: https://developer.apple.com/design/human-interface-guidelines/materials (page data: https://developer.apple.com/tutorials/data/design/human-interface-guidelines/materials.json)
Retrieved: 2026-12-12

- "A material is a visual effect that creates a sense of depth, layering, and hierarchy between foreground and background elements."
- Two types: **Liquid Glass** and **standard materials**.
- "Liquid Glass forms a distinct functional layer for controls and navigation elements — like tab bars and sidebars — that floats above the content layer".
- "**Don't use Liquid Glass in the content layer.** ... use Standard materials for elements in the content layer".
- "**Use Liquid Glass effects sparingly.** ... overusing this material in multiple custom controls" distracts from content.
- Variants: **regular** "blurs and adjusts the luminosity of background content to maintain legibility" (most system components); **clear** "is highly translucent" — "Only use clear Liquid Glass for components that appear over visually rich backgrounds" (photos, video).
- Clear glass over bright content: "consider adding a dark dimming layer of 35% opacity".
- Standard materials (iOS): ultra-thin, thin, regular (default), thick. "Thicker materials, which are more opaque, can provide better contrast for text"; thinner ones keep context. Use vibrant label/fill colors on materials; "avoid using quaternary on top of the thin and ultraThin materials, because the contrast is too low."
- "Avoid selecting a material ... based on the apparent color it imparts" — system settings (e.g. Reduce Transparency) change it.

## Web translation for WatchParty (our design tokens, not Apple's)

| HIG concept | CSS token / rule |
|---|---|
| Liquid Glass, regular (tab bar, top bar, floating filter bar) | `--glass-regular: color-mix(in srgb, var(--bg) 62%, transparent)` + `backdrop-filter: blur(24px) saturate(180%)` |
| Liquid Glass, clear (only over the match hero photo) | `--glass-clear: color-mix(in srgb, var(--bg) 22%, transparent)` + 35% dark dim layer when the photo is bright |
| Standard material, content layer (venue cards) | opaque or near-opaque `--surface` (no blur) |
| Reduce Transparency | `@media (prefers-reduced-transparency: reduce)` → solid `--surface-elevated` |
| No backdrop-filter support | `@supports not (backdrop-filter: blur(1px))` → solid fallback |
