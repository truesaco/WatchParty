# Writing delegation prompts that work

Source: Claude API docs, "Prompting best practices", https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices
Retrieved: 2026-12-12

## What the docs say
- "Think of Claude as a brilliant but new employee who lacks context". Key test: would a colleague with minimal context be able to follow the prompt?
- Be specific about the output format and constraints. Use numbered steps when order or completeness matters.
- Use XML tags (`<instructions>`, `<context>`, `<input>`) when a prompt mixes several kinds of content.
- Subagent orchestration: the latest models delegate readily. "Watch for overuse". The docs' suggested guidance: use subagents when tasks can run in parallel, need isolated context or are independent workstreams; for simple, sequential or single-file work, work directly.
- Investigate before answering: "Never speculate about code you have not opened."

## What this means here
- Use the template in `examples/02-handoff-routing.md`. Put each input inside its own tag. Always ask for the hand-off note format from `watchparty-project-context`.
- Do a one-line fix yourself. Don't start an expert for it.
