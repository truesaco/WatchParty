# Marketplace metrics

Source: Andreessen Horowitz (a16z), "13 Metrics for Marketplace Companies", published 2020-02-21.
https://a16z.com/13-metrics-for-marketplace-companies/
Retrieved: 2026-12-12. This was read as a page summary (Firecrawl), so the definitions below are the summary's, paraphrased. Check the article before citing exact formulas.

## The 13 metrics (from the summary)

1. **Match rate**: how well buyers and sellers connect.
2. **Market depth**: how much supply is available.
3. **Time to match**: how long a match takes.
4. **Concentration / fragmentation**: how concentrated the transactions are.
5. **Take rate**: the marketplace's revenue as a share of GMV; a signal of the value it adds.
6. **Unit economics**: profitability trends.
7. **Prevalence of multi-tenanting**: users who also use other services.
8. **Switching / multi-homing costs**: how easy it is to join or leave.
9. **User retention cohorts**: whether retention improves over time.
10. **Core action retention**: retention measured on the key action, not just on visits.
11. **Dollar retention**: revenue retained per cohort.
12. **Retention by location**: retention compared across markets.
13. **Power user curves**: the distribution of how often users engage.

## WatchParty definitions (our adaptation; not from the source)

WatchParty is a listing marketplace with no transactions in v1, so GMV-based metrics map to proxies:

| a16z metric | WatchParty metric | Definition |
|---|---|---|
| Match rate | **Match coverage** | Share of upcoming tracked matches (next 7 days) that have ≥ 1 approved bar listing |
| Market depth | **Depth per match** | Median number of listing bars per covered match; for big matches, bars per area |
| Time to match | **Time to bar** | Median seconds from opening a match to the first "Directions" tap |
| Core action retention | **Directions retention** | Of fans who tapped Directions in week 0, the share who tap again in weeks 1–4 |
| Concentration | **Top-bar share** | Share of Directions taps going to the top 3 bars (too high = thin supply) |
| Take rate | **Featured revenue per active bar** | Featured revenue ÷ bars with ≥ 1 listing that month |
| Retention by location | Directions retention by area | Miami-Dade vs Broward vs Palm Beach |
| Power user curve | Fan days active per month | Histogram of 1–30 days |

These are the numbers that prove value to bars (directions taps from fans). Measure them without personal data: count events, not people's locations.
