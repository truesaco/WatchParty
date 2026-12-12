# Skills (`.claude/skills/<name>/SKILL.md`)

Source: Claude Code docs, "Extend Claude with skills", https://code.claude.com/docs/en/skills
Retrieved: 2026-12-12

## What the docs say
- A skill is a folder with a `SKILL.md` file. Its YAML frontmatter is followed by the instructions.
- `description` is recommended: "What the skill does and when to use it. Claude uses this to decide when to apply the skill." Put the key use case first. If it is omitted, the first non-empty line is used.
- `disable-model-invocation: true` means Claude can't invoke the skill on its own. Use it for side-effecting workflows such as `/deploy`. It also **prevents the skill from being preloaded into subagents**.
- `user-invocable: false` hides the skill from the `/` menu. Use it for background knowledge.
- "Keep `SKILL.md` under 500 lines. Move detailed reference material to separate files." Supporting files can sit next to SKILL.md and be linked from it.
- Skills preloaded through an agent's `skills:` field are injected in full at startup.

## WatchParty rules
- There are 12 project skills, all knowledge skills. None of them may set `disable-model-invocation: true`, because that would silently break preloading into the agents.
- Keep each SKILL.md under 500 lines. Put long reference material in `knowledge/<agent>/docs/`.
