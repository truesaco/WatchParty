# Color, Dark Mode and contrast (Apple HIG)

Sources:
- https://developer.apple.com/design/human-interface-guidelines/color (page data: https://developer.apple.com/tutorials/data/design/human-interface-guidelines/color.json)
- https://developer.apple.com/design/human-interface-guidelines/dark-mode (page data: https://developer.apple.com/tutorials/data/design/human-interface-guidelines/dark-mode.json)
- https://developer.apple.com/design/human-interface-guidelines/accessibility (page data: https://developer.apple.com/tutorials/data/design/human-interface-guidelines/accessibility.json)
Retrieved: 2026-12-12

- "Make sure all your app's colors work well in light, dark, and increased contrast contexts."
- Dynamic system colors are "semantically defined by its purpose, rather than its appearance". "Avoid redefining the semantic meanings" (e.g. don't use the separator color for text).
- Liquid Glass color: "Avoid using similar colors in control labels if your app has a colorful background"; avoid overlapping similar colors between content and controls.
- Dark Mode palette uses "dimmer background colors and brighter foreground colors"; they "aren't necessarily inversions". Test with Increase Contrast and Reduce Transparency, separately and together.
- Contrast (Dark Mode page): "At a minimum, make sure the contrast ratio between colors is no lower than 4.5:1. For custom foreground and background colors, strive for a contrast ratio of 7:1, especially in small text."
- Accessibility page table:

| Text size | Text weight | Minimum contrast ratio |
|---|---|---|
| Up to 17 pts | All | 4.5:1 |
| 18 pts | All | 3:1 |
| All | Bold | 3:1 |

- "Soften the color of white backgrounds" in images shown in Dark Mode.

WatchParty: text on glass is measured against the **worst-case** backdrop (the brightest content that can scroll under it), not against the glass tint alone. Example 01 computes this.
