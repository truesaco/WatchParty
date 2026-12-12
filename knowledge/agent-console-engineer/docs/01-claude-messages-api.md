# Claude Messages API: request, response, models, stop reasons, refusal fallback

Sources:
- https://platform.claude.com/docs/en/api/messages/create
- https://platform.claude.com/docs/en/about-claude/models/overview
- https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons
- https://platform.claude.com/docs/en/build-with-claude/refusals-and-fallback
Retrieved: 2026-12-12

## Request (POST /v1/messages)

- Required: `model`, `max_tokens`, `messages` (each `{ role: "user" | "assistant", content: string | ContentBlock[] }`).
- Common optional: `system` (string or text blocks), `stream`, `stop_sequences`, `tools`, `tool_choice`, `thinking`, `output_config` (holds `effort`), `metadata.user_id`.
- Headers when calling raw HTTP: `x-api-key` (or `Authorization: Bearer`), `anthropic-version`, `content-type: application/json`. The SDK sets them. In WatchParty the key lives only in the Netlify Function env var `ANTHROPIC_API_KEY`.
- Prefill (a final `assistant` message) is not supported on current models and returns 400.

## Response

`{ id, type: "message", role: "assistant", model, content: [...], stop_reason, stop_sequence, stop_details, usage }`
- `content` blocks: `text`, `thinking`, `tool_use` (`id`, `name`, `input`), …
- `usage`: `input_tokens`, `output_tokens`, `cache_creation_input_tokens`, `cache_read_input_tokens`, … Total input = `input_tokens + cache_creation_input_tokens + cache_read_input_tokens`.

## stop_reason values and what to do (quoted table, abridged)

| Value | When | What to do |
|---|---|---|
| `end_turn` | "Claude completed its response naturally." | Use the response. |
| `max_tokens` | "reached your `max_tokens` limit" | Raise `max_tokens` or continue. |
| `stop_sequence` | one of your `stop_sequences` | Read `stop_sequence`. |
| `tool_use` | "Claude is calling a tool." | "Run the tool and return the result." |
| `pause_turn` | server-tool loop hit its limit | Send the assistant content back to continue. |
| `refusal` | "Claude declined to respond." | "Read `stop_details` and retry on a fallback model". |
| `model_context_window_exceeded` | filled the context window | Treat as truncated. |

Always check `stop_reason` before reading `content`.

## Refusal fallback (beta, Claude API)

"Set `fallbacks` to `"default"`, and the API retries a declined request on the fallback model Anthropic recommends for its refusal category."

```ts
const response = await client.beta.messages.create({
  model: "claude-opus-5-5",
  max_tokens: 1024,
  messages: [{ role: "user", content: "Hello, Claude" }],
  fallbacks: "default",
  betas: ["server-side-fallback-2026-07-01"],
});
```

## Models (overview page)

"If you're unsure which model to use, start with Claude Opus 5.5 for most workloads." All current models: 1M context, 128K max output.

| Model | API ID | $ in / out per MTok | Default effort |
|---|---|---|---|
| Claude Opus 5.5 | `claude-opus-5-5` | $4 / $20 | medium |
| Claude Sonnet 5.5 | `claude-sonnet-5-5` | $2 / $10 | high |
| Claude Haiku 5.5 | `claude-haiku-5-5` | from $0.10 / $0.50 | medium |
| Claude Fable 5.2 | `claude-fable-5-2` | $8 / $40 | high |

- "Every Claude model ID is a pinned snapshot" — never append a date suffix.
- Adaptive thinking is the default on current models; manual `budget_tokens` is "not accepted on later models". Control depth with `output_config: { effort: "low" | "medium" | "high" | "xhigh" | "max" }`.
- WatchParty maps an agent file's `model: opus|sonnet|haiku` to these IDs in `agents-list` (D10).
- Design rule from the Anthropic Claude API reference skill (not re-verified on a docs page): on Opus 5.5 / Sonnet 5.5, forced `tool_choice` (`any` / `tool`) returns 400 — use `{ type: "auto" }` with `strict: true` tools and steer from the system prompt.
