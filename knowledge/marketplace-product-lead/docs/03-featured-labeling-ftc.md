# Paid placement ("Featured") must be clearly labeled

Source: U.S. Federal Trade Commission, "Native Advertising: A Guide for Businesses", published 2015-12-22.
https://www.ftc.gov/business-guidance/resources/native-advertising-guide-businesses
Retrieved: 2026-12-12. This was read as a page summary (Firecrawl). It is not legal advice; get a lawyer's view before launch.

## What the source says (from the summary)

- Native ads look like non-advertising content and can mislead people about their commercial nature.
- The FTC's principle: **an ad must be identifiable as an ad**, judged by its overall presentation.
- **Disclosures must be clear and prominent, and placed close to where consumers are likely to look.**
- The guide gives examples of when a disclosure is needed and when it may not be.
- All digital advertising should be designed so people can easily recognize that it is promotional.

## What this means for WatchParty

- A Featured bar is paid placement, so it must carry a visible label **on the card itself**, next to the bar name. A footnote or a tooltip is not enough.
- Use the label **"Featured"** in English and **"Destacado"** in Spanish. The label must be:
  - text, not only a color or an icon;
  - readable by screen readers (as part of the card's accessible name);
  - meeting contrast (4.5:1).
- Do not style Featured cards so they look like the app's own neutral ranking ("Best match", "Top pick").
- Sorting rule: Featured bars may be pinned first only among bars that actually show the selected match. Featured must never place a bar under a match it doesn't show.
- Keep `featured_until` honest: when it passes, the label and the boost go away together (both read the same field).
