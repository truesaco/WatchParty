# Accessibility (Apple HIG)

Source: https://developer.apple.com/design/human-interface-guidelines/accessibility (page data: https://developer.apple.com/tutorials/data/design/human-interface-guidelines/accessibility.json)
Retrieved: 2026-12-12

| Platform | Default control size | Minimum control size |
|---|---|---|
| iOS, iPadOS | **44x44 pt** | 28x28 pt |

| Platform | Default text size | Minimum text size |
|---|---|---|
| iOS, iPadOS | 17 pt | 11 pt |

| Text size | Text weight | Minimum contrast ratio |
|---|---|---|
| Up to 17 pts | All | 4.5:1 |
| 18 pts | All | 3:1 |
| All | Bold | 3:1 |

- "Support larger text sizes ... Ideally, give people the option to enlarge text by at least 200 percent".
- If default contrast is short, provide a higher-contrast scheme under Increase Contrast; check light and dark.
- "Describe your app's interface and content for VoiceOver."
- "Be cautious with fast-moving and blinking animations" — with Reduce Motion: tighten springs, track gestures directly, and replace x/y/z transitions with fades.
- Support VoiceOver, Full Keyboard Access, Switch Control and similar; audit with Accessibility Inspector (on the web: VoiceOver on iPhone, TalkBack on Android, axe in CI).

WatchParty copy rule: everything a screen reader announces exists in English and Spanish (es-US), e.g. "Sound on" / "Con sonido", "Featured" / "Destacado".
