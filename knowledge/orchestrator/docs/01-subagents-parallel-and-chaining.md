# Running subagents: parallel, chained, context

Source: Claude Code docs, "Create custom subagents", https://code.claude.com/docs/en/sub-agents
Retrieved: 2026-12-12

## What the docs say
- **Each subagent starts with a fresh, isolated context.** It does not see the conversation, the skills already invoked or the files already read. "Claude composes a delegation message that summarizes the task". A subagent's context holds:
  - its own system prompt (the agent file's body);
  - the task message;
  - the CLAUDE.md files;
  - a git status snapshot;
  - its preloaded `skills`.
- **Run parallel research:** "For independent investigations, spawn multiple subagents to work simultaneously". Warning from the docs: results return to the main conversation, so many detailed results consume context.
- **Chain subagents:** "Each subagent completes its task and returns results to Claude, which then passes relevant context to the next subagent."
- **Restrict who you can spawn:** for an agent run as the main thread with `claude --agent`, the line `tools: Agent(worker, researcher), ...` limits which agent types it may spawn. If `Agent` is left out of `tools`, the agent can't spawn any.
- **Concurrency:** by default, at least 20 subagents can run at once. At the limit, the call fails with "Concurrent subagent limit reached".
- **Choose main conversation vs subagent.** Use subagents when:
  - the output is verbose;
  - you want tool restrictions;
  - the work is self-contained and can return a summary.

  Use the main conversation when:
  - there is a lot of back-and-forth;
  - phases share a lot of context;
  - the change is quick.

## What this means for the orchestrator
- Every delegation prompt must stand alone. Include:
  - the goal;
  - the files;
  - the relevant decision IDs (D1–D18);
  - the previous expert's hand-off note, pasted in full;
  - the definition of done.
- Start independent tracks in **one** message with several Agent calls. Chain them only when one track needs another's output.
- Ask each expert to return only its hand-off note plus key findings, not full file dumps. This protects your context.
