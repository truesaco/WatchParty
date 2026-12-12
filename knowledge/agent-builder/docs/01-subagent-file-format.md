# Subagent file format (`.claude/agents/*.md`)

Source: Claude Code docs, "Create custom subagents", https://code.claude.com/docs/en/sub-agents
Retrieved: 2026-12-12

## What the docs say (frontmatter reference)
- `name` (**required**): a unique identifier, at most 256 characters, with no `:`. The filename doesn't have to match.
- `description` (**required**): when Claude should delegate to this subagent.
- `tools`: a comma string or a YAML list. If omitted, the subagent inherits every tool. "If no entry in the list resolves to a tool, the subagent usually fails to launch".
- `disallowedTools`: removed from the inherited or listed tools. An entry with a specifier, such as `Bash(git push *)`, still removes the whole tool.
- `model`: `sonnet`, `opus`, `haiku`, `fable`, a full model ID, or `inherit`.
- `skills`: preloaded at startup; "The full skill content is injected, not only the description."
- Also available: `permissionMode`, `maxTurns`, `effort` (low…max), `isolation: worktree`, `color`, `memory` (user/project/local), `initialPrompt` (only with `--agent`), `omitClaudeMd`, `background`, `hooks`, `mcpServers`.
- `color` accepts red, blue, green, yellow, purple, orange, pink or cyan.
- The markdown **body** is the system prompt.
- `Agent(type, ...)` in `tools` limits spawning only when the agent runs as the main thread (`claude --agent`).
- By default, nesting goes up to three layers below the main conversation. To keep a subagent from spawning others, leave `Agent` out of its tools or add it to `disallowedTools`.

## WatchParty rules on top
- Experts have `disallowedTools: Agent`. Only the orchestrator spawns.
- Every agent's `skills` includes `watchparty-project-context`.
- The body starts with a `# Display Name` heading and a `**Personality:**` line, because the Agent Console reads them (D10).
- The body has a `## Before you answer` section that points to `knowledge/<name>/`.
- `examples/01-validate-agents.mjs` checks all of these rules.
