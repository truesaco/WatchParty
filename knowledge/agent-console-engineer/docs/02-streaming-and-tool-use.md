# Streaming and tool use (Claude API, TypeScript SDK)

Sources:
- https://platform.claude.com/docs/en/build-with-claude/streaming
- https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview
Retrieved: 2026-12-12

## Streaming event order

1. `message_start` (Message with empty `content`)
2. per block: `content_block_start` → `content_block_delta`* → `content_block_stop`
3. `message_delta` (`stop_reason`, cumulative `usage`)
4. `message_stop`
- `ping` may appear anywhere; unknown event types must be ignored.
- Deltas: `text_delta` (`text`), `input_json_delta` (`partial_json` — concatenate, parse after `content_block_stop`), `thinking_delta`, `signature_delta`.
- An `error` event (e.g. `overloaded_error`) can arrive mid-stream; the SDK ends the stream with an error.

```typescript
const stream = client.messages.stream({
  model: "claude-opus-5-5",
  messages: [{ role: "user", content: "Hello" }],
  max_tokens: 256
});
for await (const event of stream) {
  if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
    process.stdout.write(event.delta.text);
  }
}
```

Use `await stream.finalMessage()` when you need the full `Message` without handling events. For large `max_tokens`, streaming avoids HTTP timeouts. WatchParty chat: a streaming Netlify Function (60 s, 20 MB limit) forwards `text_delta`s to the browser as SSE.

## Tool definitions

```json
{
  "name": "get_stock_price",
  "description": "Get the current stock price for a given ticker symbol.",
  "input_schema": {
    "type": "object",
    "properties": { "ticker": { "type": "string", "description": "The stock ticker symbol, e.g. AAPL for Apple Inc." } },
    "required": ["ticker"]
  }
}
```

- `name` must match `^[a-zA-Z0-9_-]{1,128}$`. Optional: `description`, `strict`, `cache_control`, `input_examples`.
- "Add `strict: true` to your custom tool definitions to ensure Claude's tool calls always match your schema exactly."
- `tool_choice`: `auto` (default), `any`, `tool`, `none`; `disable_parallel_tool_use` on auto/any/tool.

## The loop

1. Response has `stop_reason: "tool_use"` and one or more `tool_use` blocks (`id`, `name`, `input`).
2. Append the assistant `response.content` **unchanged** to `messages`.
3. Add one user message whose content is a `tool_result` block per call: `{ type: "tool_result", tool_use_id, content, is_error? }` (`is_error: true` for failures; do not send `is_error` and `status` together).
4. Call again; stop on `end_turn`, or on your own step/spend cap.

WatchParty job tools (`read_file`, `list_files`, `search`, `propose_change`) read the **bundled source snapshot**, never GitHub; only `agent-approve` talks to GitHub (D4).
