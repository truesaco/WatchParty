# Prompt injection (OWASP) plus the two scoping controls we rely on (Supabase RLS keys, GitHub fine-grained token)

Sources:
- https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html (source: https://github.com/OWASP/CheatSheetSeries/blob/master/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.md)
- https://genai.owasp.org/llmrisk/llm01-prompt-injection/ (source: https://github.com/OWASP/www-project-top-10-for-large-language-model-applications/blob/main/2_0_vulns/LLM01_PromptInjection.md)
- https://supabase.com/docs/guides/database/postgres/row-level-security and https://supabase.com/docs/guides/api/api-keys
- https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens
Retrieved: 2026-12-12

## Prompt injection

- **Indirect** injection: "Malicious instructions hidden in external content that the LLM processes", e.g. "Code comments and documentation that AI coding assistants analyze". For WatchParty: repo files the job reads, venue text, match names.
- Structured prompts help but "do not treat text labels or prompt wording as an enforcement boundary"; "enforce permissions at the tool boundary".
- **Human-in-the-loop**: "Require human approval for consequential tool actions before execution. ... The execution component must verify approval for the exact action." → Approve commits only the stored proposal by ID, re-validated server-side.
- Agent defenses: "Validate tool calls against user permissions", "tool-specific parameter validation", "least privilege".
- **Server-side enforcement**: "A control that runs only in the browser is advisory". "Conversation history received from the client is untrusted input ... a forged `assistant` or `tool` message" is possible. Review point: `agent-chat` accepts client history — acceptable only because chat has **no tools**; jobs must keep their transcript server-side, and "Re-check authorization for every action at execution time".
- Monitoring: rate limiting per user; log decisions without secrets or full prompts.

## Supabase scoping (see supabase-engineer notes for detail)

- Publishable key → `anon`/`authenticated`, limited by RLS; secret/`service_role` key bypasses RLS and "must never leave your control"; "A secret key doesn't work in a browser" (401 on browser User-Agent).
- Grants are separate from policies: revoke default grants you don't need.
- "A `security definer` function in an exposed schema is callable over the Data API with the creator's privileges."

## GitHub fine-grained token

- Limited to one resource owner and "Only select repositories"; permission `contents: read, write`; **no** `workflows` permission (so `.github/workflows` cannot be changed even by a valid token); expiration set; "Personal access tokens are like passwords".
