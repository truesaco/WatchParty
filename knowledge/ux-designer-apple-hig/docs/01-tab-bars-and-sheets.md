# Tab bars and sheets (Apple HIG)

Sources:
- https://developer.apple.com/design/human-interface-guidelines/tab-bars (page data: https://developer.apple.com/tutorials/data/design/human-interface-guidelines/tab-bars.json)
- https://developer.apple.com/design/human-interface-guidelines/sheets (page data: https://developer.apple.com/tutorials/data/design/human-interface-guidelines/sheets.json)
Retrieved: 2026-12-12

## Tab bars

- "A tab bar lets people navigate between top-level sections of your app."
- "**Use a tab bar to support navigation, not to provide actions.**"
- "Make sure the tab bar is visible when people navigate to different sections" (exception: a modal covers it).
- "Use the appropriate number of tabs" and "**Avoid overflow tabs**" (the trailing tab becomes "More" when space runs out).
- "**Don't disable or hide tab bar buttons, even when their content is unavailable.**" Show an empty state instead.
- "Include tab labels" — "Use single words whenever possible."
- Badges only for critical new information.
- "A tab bar floats above content at the bottom of the screen. Its items rest on a Liquid Glass background". It "can include a dedicated search tab at the trailing end."
- Avoid tab label colors similar to colorful content backgrounds.

WatchParty fan app: **Matches · Bars · Saved** (+ owners see **My Bar**; admins reach Admin/Agents from a profile menu, not a tab). Search lives in Matches.

## Sheets

- "A sheet helps people perform a scoped task that's closely related to their current context."
- iOS sheets can be modal or nonmodal; resizable sheets use **detents** and should "Include a grabber".
- "**Display only one sheet at a time** from the main interface."
- "If you provide a Done button, always pair it with a Cancel button"; "Avoid showing all three buttons — Cancel, Done, and Back — together." Cancel on the leading edge, Done on the trailing edge.
- "Present a sheet in a reasonable default size."

WatchParty: Filters (Sound on, Has specials, Distance) = medium-detent sheet with Cancel/Apply; Venue detail = sheet over the map/list with a grabber; owner "Add match to my bar" = form sheet.
