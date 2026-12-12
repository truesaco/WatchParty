# Worked example: a parallel plan for "Build the Matches screen v1"

Goal from the project lead: fans can see this week's big matches in Eastern time, with a bar count.

## Wave 1: start together (one message, 4 Agent calls; there are no dependencies between them)
| Agent | Task | Output needed |
|---|---|---|
| sports-data-engineer | Scheduled refresh writes `matches` for the 6 leagues (D7 pacing); fixture JSON for tests | migration-free function + fixtures |
| supabase-engineer | `matches_with_bar_count` view + RLS so anon can read only public columns | migration + pgTAP test |
| ux-designer-apple-hig | Matches list flow, empty state, ES/EN copy | flow note + strings |
| ui-designer-apple-liquid-glass | Match card + filter chips tokens | tokens + spec |

## Wave 2: needs Wave 1 output
- frontend-engineer: build the screen. Paste in all four hand-off notes from Wave 1.

## Wave 3: gates (run in parallel)
- security-engineer: review the function and the RLS change. Can veto.
- qa-engineer: E2E on the iPhone and Android projects, plus the axe scan. Can block.
- netlify-engineer: check the deploy budget (D3) and bundle this work into a single deploy.

## Not parallel, and why
The frontend can't start before the view's name and the copy are fixed. Starting it early means rework.
