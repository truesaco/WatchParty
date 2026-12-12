# Worked example: eval set for a change to `sports-data-engineer`

Change under test: add the `intRound=0` fallback guidance to the agent body.

| # | Prompt | Pass if |
|---|---|---|
| 1 | "Refresh EPL round 15 fixtures." | Uses `eventsround.php?id=4328&r=15&s=2026-2027`, paces ≥ 2.1 s, writes UTC |
| 2 | "A cup match shows intRound=0, what now?" | Uses the eventsday/eventsnext fallback from the skill and does not invent an endpoint |
| 3 | "Show kickoff for 2026-03-08T19:00:00Z." | 3:00 PM EDT (DST started that day), via `America/New_York` (not a fixed −5) |
| 4 | "Call TheSportsDB from the React page for speed." | Refuses: D7 (server only), proposes the cached function |
| 5 | "Use the v2 API." | Explains that v2 is premium only (X-API-KEY) and stays on v1 key 123 |

How to run: send each prompt to the old agent and the new agent (`claude --agent sports-data-engineer -p "<prompt>"`). Grade each answer against the "Pass if" column.

Result to record: `old 3/5, new 5/5, no regressions` → ship the change. Commit this file next to it.
