# Agent knowledge

There is one folder per agent in `.claude/agents/`. Each has:
- `docs/`: reference notes taken from the official documentation. Each note has its source link and the date it was retrieved.
- `examples/`: 2–3 small worked examples that show what good looks like. Every runnable example was run and passed on 2026-12-12. Run `.mjs` files with `node`. They use the pre-installed Playwright; the QA axe example also needs `@axe-core/playwright`.

Every agent's `## Before you answer` section tells it to read its folder first and to prefer it over memory. `docs/decisions.md` still overrides everything.

Validate the team with:

```bash
node knowledge/agent-builder/examples/01-validate-agents.mjs
```
