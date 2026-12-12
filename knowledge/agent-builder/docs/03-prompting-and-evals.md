# Prompting agents, and evaluating changes

Source: Claude API docs, "Prompting best practices", https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices
Retrieved: 2026-12-12

## What the docs say
- Be clear and direct, and state the output format. Use numbered steps when order matters.
- Examples are "one of the most reliable ways to steer" output. Make them relevant, diverse and structured in `<example>` tags. "Include 3–5 examples for best results."
- Self-correction chain: draft → review against criteria → refine. Use separate calls so each step can be logged and evaluated.
- Avoid focusing on passing tests and hardcoding. Minimize hallucinations: "Never speculate about code you have not opened."

## How we evaluate an agent change (our practice)
1. Before editing, write 3–5 eval prompts with pass criteria. Include an edge case and a "should refuse or escalate" case. Use the template in `examples/02-agent-eval.md`.
2. Run them on the old agent and on the new one. Record pass/fail per case.
3. Ship the change only if nothing regresses. Commit the eval with the change.
