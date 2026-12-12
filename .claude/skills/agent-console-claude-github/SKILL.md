---
name: agent-console-claude-github
description: How WatchParty's in-app Agent Console works. Agent list from .claude/agents (name and personality from the body), streaming chat through the Claude API in a Netlify Function, background job loop over a bundled source snapshot, proposals with diffs, and Approve → deploy-budget check → stale check → atomic commit to main with one fine-grained GitHub token. Use for any Agent Console, Claude API or GitHub-commit work.
---

# Agent Console (details: `docs/06-agent-console.md`, decisions D2–D6, D10)

## Pieces
| Function | Type | Job |
|---|---|---|
| `agent-list` | sync | Returns `{id, name, model, personality}` from `generated/agents.json`. **No system prompts.** |
| `agent-chat` | streaming (60 s) | One chat turn via the Claude API, as SSE |
| `agent-job-start` / `agent-job-background` / `agent-job-status` | sync / background (15 min) / sync | Tool loop producing a proposal. Progress goes to `agent_job_events`. The page polls every 2 s. |
| `agent-approve` | sync | Deploy budget → re-validate → stale check → atomic commit to `main` |

`scripts/build-agents.mjs` parses `.claude/agents/*.md` at build time: frontmatter `name` and `model`, the first `# ` heading as the display name, and the `**Personality:**` line (D10). The build fails on unknown models.

## Claude API (official `@anthropic-ai/sdk`, key in `ANTHROPIC_API_KEY`, server only)
- Models: `opus` → `claude-opus-5-5` (default), `sonnet` → `claude-sonnet-5-5`, `haiku` → `claude-haiku-5-5`. Exact IDs, no date suffix, through a server-side allow-list.
- Stream with `client.messages.stream(...)` (or `client.beta.messages.stream` with `betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default'`). Use `await stream.finalMessage()`.
- Opus 5.5: thinking is always adaptive. Control it with `output_config: { effort }` (`low` for chat, `high` for jobs).
- **No forced `tool_choice` (`any`/`tool`) on Opus 5.5 and Sonnet 5.5**: use `auto` + `strict: true` tools + a prompt instruction. No assistant prefill.
- Always check `stop_reason`: `end_turn`, `tool_use`, `max_tokens`, `refusal` (show "the agent declined").
- Put `cache_control` after the stable system prompt and tools. Log `usage` tokens for the audit.

## Job tools (run inside the function)
- `list_files(prefix)`, `read_file(path)`: read the **bundled snapshot** of allow-listed source (`included_files`). **No GitHub call, no token (D4).**
- `propose_change({title, rationale, files:[{path, action, content}]})`: validates against the allow-list and stores an `agent_proposals` row with `base_sha = COMMIT_REF` and a server-computed diff. **Never commits.**
- Limits: 25 tool calls, 12 min, about 16k `max_tokens` per turn. Pause and continue with state in Blobs. The handler is idempotent.

## v1: off until the keys are added (D20)
Production has no `ANTHROPIC_API_KEY` and no `GITHUB_TOKEN` in v1. After `requireAdmin`, chat and job start return `503 agent_console_disabled` without the Claude key, and Approve returns it without the GitHub token. The agent list still loads and reports `features: { chat, approve }` as booleans. When added, both keys go in the Production context only (D21).

## Approve (`POST /api/agent/proposals/:id/approve`, body has **only the ID**)
1. `requireAdmin` (role admin. No MFA in v1, D5).
2. **Deploy budget (D3, D16):** refuse at **8 or more** production deploys this month (`deploys_this_month()` counts every production deploy, human pushes too), or when the month's `credits_over_80` flag is set. The last 2 deploys are kept for human fixes.
3. Re-validate the paths and content (`security-guardrails`).
4. Stale check: the current blob SHA on `main` must equal the SHA in the snapshot for every file, else `stale`.
5. Atomic commit: get the ref → get the commit (tree) → `POST git/trees` (base_tree, inline content, `sha: null` deletes) → `POST git/commits` → `PATCH git/refs/heads/main` (`force: false`). One file may use `PUT contents/{path}` with `sha`.
6. Message `agent(<id>): <title>` + `Approved-by:` + `Proposal:` trailers. Save `commit_sha` and an audit row. Netlify deploys automatically.

## UI rules
Admin only. The chat log is sanitized Markdown. Diffs are shown as escaped text. Show "deploys left this month" next to Approve.
