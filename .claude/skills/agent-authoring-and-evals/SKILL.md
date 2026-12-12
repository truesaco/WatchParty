---
name: agent-authoring-and-evals
description: How to write and improve WatchParty's Claude Code subagents (.claude/agents) and project skills (.claude/skills), choose models and tools, and evaluate agents before changing them. Use when creating, editing, reviewing or measuring an agent or skill.
---

# Agent authoring and evals

## Subagent file (`.claude/agents/<name>.md`)
- YAML frontmatter must start on line 1. Required: `name` (unique, no `:`) and `description`. Unknown keys are ignored.
- Fields we use: `name`, `description` (routing text: what it does + "Use proactively when …"), `tools` (comma list), `disallowedTools` (experts: `Agent`), `model` (`opus` | `sonnet` | `haiku` | `inherit` | full ID), `skills` (YAML list, full content preloaded at startup, max 32), `color`.
- **Body (D10):** the first line is `# <Display name> — <role>`, then `**Personality:** <one line>`, then the system prompt: mission, responsibilities, inputs and outputs, boundaries, and the hand-off note from `watchparty-project-context`.
- Experts get `disallowedTools: Agent`, so all hand-offs go through the orchestrator (D12). Only the orchestrator gets the `Agent` tool.
- Keep descriptions short and distinct, because Claude routes on them. Put details in the body, which loads only when the agent runs.
- Changes to `.claude/agents/` are picked up within seconds. If not, restart the session.

## Skill file (`.claude/skills/<name>/SKILL.md`)
- Frontmatter: `name` (equal to the directory name), `description` (key use case first, under about 1,000 characters). Do **not** set `disable-model-invocation: true`, because that blocks preloading through `skills:`.
- Keep the body under 500 lines. State what to do. Point to `docs/…` for long reference material.
- A skill is shared knowledge. Role-specific instructions belong in the agent body.

## Model choice (current IDs: `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`)
- `opus`: hard reasoning and costly mistakes: orchestrator, software-architect, security-engineer, agent-console-engineer (D14).
- `sonnet`: strong everyday engineering and design (the other experts, including agent-builder).
- `haiku`: small, well-defined jobs whose output scripts can check (netlify-engineer). Move an agent up if its eval shows misses.
- The table of all models is `docs/agent-brains.md`. Keep it in sync whenever `model:` changes.

## Evals before changes
1. Keep 3–5 representative tasks per agent in `docs/agent-evals/<agent>.md`, each with the expected outcome and a pass/fail rubric (did it stay in its lane, follow the decisions, write the hand-off note, produce a correct result).
2. Run the tasks on the current definition and record the scores.
3. Change one thing (prompt, model, tools or skills) and re-run.
4. Keep the change only if it scores better, with no regression on the other tasks. Record the result in the eval file.
5. Flag agents whose descriptions overlap (the same task routes to two agents) and fix the descriptions.

## Checklist for a new or changed agent
- [ ] Listed in `docs/expert-roster.md` with its skills.
- [ ] `name` equals the file name. The description says when to use it.
- [ ] Display name and personality are in the body.
- [ ] Tools are the minimum needed. Experts have `disallowedTools: Agent`.
- [ ] Every skill in `skills:` exists in `.claude/skills/`.
