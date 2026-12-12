# Worked example 1: fan flow "Find a bar showing Arsenal vs Bournemouth" (HIG-aligned)

Goal: from cold start to directions in **≤ 4 taps**, no account, works one-handed.

| Step | Screen / component | What the fan sees and does | HIG rule applied |
|---|---|---|---|
| 0 | **Matches** tab (tab bar: Matches · Bars · Saved) | List grouped by Eastern day: "Today", "Tomorrow", "Sat Dec 13". Each row: crest, "Arsenal vs Bournemouth", "9:00 AM EST", league chip. | Tab bar = navigation only, single-word labels, always visible. Onboarding = the content itself (no intro carousel). |
| 1 | Tap the match → **Match** screen (push) | Hero, kickoff `<time>`, primary button "**Find bars**". | One clear primary action; text label starting with a verb. |
| 2 | Tap "Find bars" → list of bars | Before location: area picker chips (Brickell, Wynwood, Fort Lauderdale) + button "Use my location". Featured bars first, each labeled "**Featured**" (word, not color alone). | Ask permission only in context; never a dead end if denied. |
| 3 | Tap "Filters" → **sheet** (medium detent, grabber) | Toggles: Sound on, Has specials; distance slider. Cancel (leading) · Apply (trailing). | One sheet at a time; Done/Apply paired with Cancel. |
| 4 | Tap a bar → **venue sheet** | Name, "Sound on", special "2x1 beers", distance, "**Directions**" button (opens Apple Maps on iOS, Google Maps elsewhere), "Save" (asks sign-in only now). | Defer sign-in until it has value; 44×44 pt targets. |

States designed up front:
- **Empty:** "No bars have listed this match yet. Know one? Tell them about WatchParty." + Share. Tab stays enabled.
- **Offline:** cached list with a polite status "Offline — showing saved matches (updated 9:12 AM)".
- **Loading:** skeleton rows, no spinners longer than 1 s without text.
- **Error (location denied):** "Location is off. Choose an area instead." + area chips.

VoiceOver order on a venue row: name → "Featured" (if any) → "Sound on" → distance → special. Spanish: "Buscar bares", "Con sonido", "Destacado", "Cómo llegar".
