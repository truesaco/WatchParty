---
name: quality-gates-testing
description: WatchParty's test strategy and definition of done. Vitest unit tests, pgTAP/Supabase RLS tests, function tests with mocks, recorded TheSportsDB fixtures, Playwright mobile end-to-end with axe accessibility scans, Lighthouse, real-device install checks and the CI order. Use when writing tests, reviewing a change for done-ness, or reporting defects.
---

# Quality gates and testing (details: `docs/07-testing-and-accessibility.md`)

## Layers
| Layer | Tool | Must cover |
|---|---|---|
| Unit | Vitest | Eastern-time helpers (incl. DST and day grouping), feed normalizer (`null` events, `results` key, `intRound = 0` fallback, pacing with fake timers), allow-list, secret scanner, model mapping |
| DB / RLS | `supabase test db` (pgTAP). Starter: `docs/scripts/rls-smoke.sql` | Every cell of the role matrix in doc 03, plus protected columns |
| Functions | Vitest + mocks (msw) | Cache headers, 401/403 for non-admins, 429 quotas, deploy-budget refusal, stale detection, GitHub call order, **no GitHub calls from the job loop** |
| E2E | Playwright, `devices['iPhone 15']` and `devices['Pixel 7']`, `--trace off` in CI | Fan journey, owner journey, offline reload, manifest and service worker, Agent Console with mocked APIs |
| Accessibility | `@axe-core/playwright` on every e2e page, plus manual VoiceOver and TalkBack | Zero serious or critical violations |
| Performance | Lighthouse CI (mobile, Deploy Preview) | Performance and accessibility ≥ 90 |

**No real third-party calls in CI.** Replay TheSportsDB fixtures from `tests/fixtures/tsdb/`. Mock Claude and GitHub.

## CI order (inside `npm run build`, so a failure means no deploy)
lint/typecheck → vitest → supabase db tests → build → secret scan of `dist/` → Playwright + axe (PR) → Lighthouse (Deploy Preview)

## Definition of done (QA blocks a change unless all are true)
- [ ] Acceptance criteria from the orchestrator's task are met, with steps to verify.
- [ ] Tests added or updated for the change, and all green.
- [ ] No new axe violations. Labels, contrast and targets are OK on mobile.
- [ ] No secrets in `dist/`. Security review done for sensitive areas.
- [ ] Docs updated if behaviour changed.
- [ ] It counts against the deploy budget (D3), so it is batched with other ready changes where possible.

## Defect report format
```
Title: <what is wrong, where>
Severity: blocker | major | minor
Steps: 1. … 2. …
Expected / Actual:
Device / browser:
Owner (agent-id): <who should fix it>
```
Real-device checks before release: install on an iPhone (Safari → Share → Add to Home Screen) and an Android phone, run the fan and owner journeys, relaunch offline.
