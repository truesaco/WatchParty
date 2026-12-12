# Scheduled Functions

Source: https://docs.netlify.com/build/functions/scheduled-functions/
Retrieved: 2026-12-12

- "This feature is available on all pricing plans." (Free included)
- Cron syntax "executed according to the UTC timezone". `0 0 * * *` = daily at midnight UTC. Extensions supported except `@reboot` and `@annually`: `@yearly`, `@monthly`, `@weekly` (Sunday 00:00), `@daily`, `@hourly`.
- The request body is JSON with `next_run` (ISO-8601 timestamp of the next invocation).
- "scheduled functions don't work with payloads or `POST` request data."

```ts
import type { Config } from "@netlify/functions"

export default async (req: Request) => {
  const { next_run } = await req.json()
  console.log("Received event! Next invocation at:", next_run)
}

export const config: Config = {
  schedule: "@hourly",
}
```

Or in `netlify.toml`:

```toml
[functions."test-scheduled-function"]
  schedule = "@hourly"
```

## Limitations (quoted)

- "Scheduled functions have a 30 second execution limit. Background functions are more appropriate for tasks that must run longer."
- "Scheduled functions only run on their schedule for published deploys — Deploy Previews and branch deploys won't trigger them automatically." Use **Run now** in the Functions UI, or `netlify functions:invoke <name>` locally.
- "You can't invoke scheduled functions directly with a URL."
- No response streaming; no Split Testing.

WatchParty: `refresh-matches` with `schedule: "0 */6 * * *"` (every 6 h, D3) only POSTs to `/.netlify/functions/refresh-matches-background` with `INTERNAL_JOB_SECRET` and returns. The ~36 paced TheSportsDB calls (≈ 76 s) run in the background function.
