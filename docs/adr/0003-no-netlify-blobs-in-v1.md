# 0003 — No Netlify Blobs in v1: job state and counters live in Supabase

- Status: accepted by the orchestrator, 2026-12-13 (proposed by the architect in the v1 build wave 2 review). No change to `decisions.md`.
- Related: D1 (no other servers), D3 (Free-plan credits), D4 (jobs read the bundled snapshot), doc 05 §1 and §6, doc 06 §4

## Context and Problem Statement

Docs 05 and 06 planned two uses of Netlify Blobs: a raw TheSportsDB response cache (`tsdb` store) and paused agent-job state (`agent-jobs` store, with a **Continue** button). The wave 2 code uses neither: `@netlify/blobs` is not a dependency, the match refresh writes straight to `matches`, and `agent-job-background` runs one tool loop with a 12-minute deadline and records progress in `agent_job_events`. Should v1 add Blobs, or record that it has none?

## Considered Options

* Add `@netlify/blobs` and build both stores as documented
* No Blobs in v1: Supabase holds all state; a job that hits 12 minutes fails and the admin starts a new one

## Decision Outcome

Chosen option: "No Blobs in v1", because:
- Supabase already holds every other piece of state (jobs, events, proposals, quotas, the deploy log), so a second store adds a dependency and a failure mode without a v1 need;
- the raw TheSportsDB cache is not needed: the refresh has a 30-minute cooldown and `matches` is the normalized copy;
- in v1 the console is off (D20), so pause/continue would be untested code. A job is capped at 25 tool calls and 12 minutes inside the 15-minute background limit.

### Consequences

* Good, because there is one less dependency, one less store to secure, and one place to look for job state.
* Good, because `agent_jobs.status = 'paused'` stays in the schema, so pause/continue can be added later without a migration.
* Bad, because a job that needs more than 12 minutes fails instead of pausing. The admin narrows the task and starts again (counts against the 10 jobs/day quota).
* Bad, because a refresh cannot be replayed from stored raw responses when debugging. The function log and the fixtures in `tests/fixtures/tsdb/` cover that.
* Revisit when the console is turned on (D20) and real jobs hit the 12-minute deadline.
