# Worked example 3: a security review of a proposed `agent-approve` change (what good looks like)

**Change under review (hypothetical):** "Speed up Approve: the browser sends `{ proposalId, files }` so the function can skip reloading the proposal."

## Findings

| # | Severity | Finding | Evidence / rule | Required fix |
|---|---|---|---|---|
| 1 | **Blocker** | Browser-supplied `files` are committed. A user (or XSS) can swap reviewed content between review and commit. | OWASP LLM cheat sheet: "The execution component must verify approval for the exact action"; "A control that runs only in the browser is advisory". docs/06: approve sends **only the ID**. | Accept only `proposalId`; load files from `agent_proposals`; re-run the path allow-list and secret-pattern checks on the stored content. |
| 2 | High | Path checks run only at proposal time. | docs/06: allow-list "enforced at proposal **and** at approval". | Call `checkPath` for every file inside `agent-approve`. |
| 3 | High | Ref update uses `force: true`. | GitHub refs API: `force` false "will make sure you're not overwriting work." | `force: false`; on 422 mark the proposal `stale`. |
| 4 | Medium | No deploy-budget check before committing. | D3: 10 production deploys/month, 15 credits each; Free plan pauses the site at 300. D16: count every production deploy, stop at 80%. | Count this month's `deploy_log` rows (`deploys_this_month()`); refuse at 8 or when `credits_over_80` is set (fail closed if the count can't be read). |
| 5 | Low | Error returns the raw GitHub message. | A10:2025, docs/06 "Never ... raw API errors". | Log server-side; return a generic message + correlation id. |

## Verdict

**Blocked** until 1–4 are fixed. Re-review needs: unit tests for a swapped-content request (expect 400), a `../` path in a stored proposal (expect rejection), a moved `main` (expect `stale`), and budget = 8 (expect refusal, zero GitHub calls).

## Hand-off note

- Status: blocked. Files: `netlify/functions/agent-approve.mts`, `tests/functions/agent-approve.test.ts`.
- Needs from agent-console-engineer: the fixes above. Needs from qa-engineer: the four tests.
- Risk if shipped: arbitrary content committed to `main` and auto-deployed.
