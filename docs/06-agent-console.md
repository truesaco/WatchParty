# 06 — Agent Console (inside the deployed app)

> Decisions D2–D6 and D10 in [decisions.md](decisions.md) apply to this page and override anything older here.

Goal: an admin-only page, `/admin/agents`, that:

1. lists every agent defined in `.claude/agents/*.md` with its **name, model and personality**;
2. lets the admin **chat** with any agent. The Claude API is called **only** from a Netlify Function, with the key in an environment variable;
3. lets an agent **propose code changes**. They are committed to GitHub **only after the admin clicks Approve**, and the push to `main` triggers a Netlify redeploy.

Sources: Claude API docs (Messages API, models, tool use, streaming), GitHub REST docs ([repository contents](https://docs.github.com/rest/repos/contents), Git database API, [fine-grained PAT permissions](https://docs.github.com/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens)), Netlify Functions, background functions, Blobs and environment variables docs, Supabase Auth docs.

## 1. Agent definitions → what the console shows

Agents use the Claude Code subagent format: one Markdown file per agent, with YAML front matter.

```markdown
---
name: pwa-engineer
description: Mobile/PWA expert for WatchParty. Use proactively for manifest, service worker, offline, install and iPhone/Android behaviour.
model: sonnet            # opus | sonnet | haiku | inherit | a full model ID
tools: Read, Grep, Glob, Edit, Write, Bash   # used by Claude Code. The console uses its own tool set (section 4).
disallowedTools: Agent
skills:
  - watchparty-project-context
  - pwa-frontend
---
# Pwa engineer — Mobile/PWA expert

**Personality:** Mobile-obsessed. Tests on a real iPhone before calling anything done.

You are the PWA engineer for WatchParty. …
```

- **Decision D10** ([decisions.md](decisions.md)): the frontmatter holds only Claude Code's own fields (`name`, `description`, `tools`, `disallowedTools`, `model`, `skills`, `color`). The **display name** is the body's first `# ` heading, and the **personality** is the body line that starts with `**Personality:**`. The rest of the body is the **system prompt**. The `description` field is routing text for Claude Code ("use proactively when…"), not the persona.
- **Model** = `model`.

Netlify Functions cannot read arbitrary repo files at runtime. So **at build time** a script (`scripts/build-agents.mjs`, a small built-in frontmatter parser, no dependency) parses `.claude/agents/*.md` into `generated/agents.json`. `_shared/claude.ts` imports that file, so esbuild bundles it into each agent function. The `/api/agent-list` function returns only the public card `{ id, name, role, model, description, personality, skills }`. The system prompt (the agent file body) is read at runtime by `loadSystemPrompt` from `.claude/agents/*.md`, which only `agent-chat` and `agent-job-background` ship, through per-function `included_files` (doc 05 §2). **System prompts are not sent to the browser.**

Model mapping (server side, an allow-list):

| Front matter | Claude model ID |
|---|---|
| `opus`, `inherit`, missing | `claude-opus-5-5` (default) |
| `sonnet` | `claude-sonnet-5-5` |
| `haiku` | `claude-haiku-5-5` |
| full ID | used only if it is in `ALLOWED_MODELS` |

## 2. Request flow

> **Paths as built (v1):** each function declares `config.path`: `GET /api/agent-list`, `POST /api/agent-chat`, `POST /api/agent-job-start` (→ `/.netlify/functions/agent-job-background`), `GET /api/agent-job-status?id=`, `POST /api/agent-approve` with body `{ "id": "<proposal uuid>" }` (only the ID). The `/api/agent/...` paths below are the original sketch.

```
Browser (/admin/agents)                     Netlify Functions                          External
───────────────────────                     ─────────────────                          ────────
GET  /api/agent/list  ───────────────────►  agent-list (auth gate) ── reads agents.json
POST /api/agent/chat  {agentId, messages} ► agent-chat (auth, rate limit) ── stream ──► api.anthropic.com
       ◄──── text/event-stream (tokens) ────┘
POST /api/agent/jobs  {agentId, task} ────► agent-job-start → invokes agent-job-background (15 min)
                                                 ├─ tool loop: read_file/list_files ──── bundled source snapshot (no GitHub)
                                                 └─ propose_change → saves Proposal (Supabase)
GET  /api/agent/jobs/:id  (poll 2 s) ─────► agent-job-status (job events + proposal diff)
POST /api/agent/proposals/:id/approve ────► agent-approve (auth, re-validate, commit) ──► GitHub (write token)
                                                                                          │ push to main
                                                                              Netlify build + deploy ◄┘
```

## 3. Chat (short turns): streaming function

A synchronous Netlify Function can **stream** for up to **60 s** (20 MB). That is enough for one conversational turn. Sketch (TypeScript, official `@anthropic-ai/sdk`):

```ts
// netlify/functions/agent-chat.mts
import Anthropic from '@anthropic-ai/sdk';
import { requireAdmin } from './_shared/auth';
import { takeQuota } from './_shared/ratelimit';
import { getAgent } from './_shared/agents';

export default async (req: Request) => {
  const user = await requireAdmin(req);         // 401/403 if not a signed-in admin (section 6)
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: 'agent_console_disabled' }, { status: 503 }); // D20
  const client = new Anthropic();               // reads ANTHROPIC_API_KEY from the function environment
  await takeQuota(user.id, 'chat');             // 429 if over the limit
  const { agentId, messages } = await req.json();
  const agent = getAgent(agentId);              // 404 if unknown. Never trust a model or prompt sent by the client.

  const stream = client.beta.messages.stream({
    model: agent.model,                         // e.g. 'claude-opus-5-5'
    max_tokens: 8000,
    system: agent.systemPrompt,
    messages: sanitize(messages).slice(-30),    // cap history length
    output_config: { effort: 'low' },           // fast chat turns. Raise it per agent if needed.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',                       // retry on a fallback model if the request is refused
  });

  const body = new ReadableStream({
    async start(ctrl) {
      const enc = new TextEncoder();
      for await (const ev of stream) {
        if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta')
          ctrl.enqueue(enc.encode(`data: ${JSON.stringify({ text: ev.delta.text })}\n\n`));
      }
      const final = await stream.finalMessage();
      ctrl.enqueue(enc.encode(`data: ${JSON.stringify({ done: true, stop: final.stop_reason })}\n\n`));
      ctrl.close();
    },
  });
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' } });
};
export const config = { path: '/api/agent/chat' };
```

Claude API facts that matter here (Claude API docs, December 2026):

- Default model `claude-opus-5-5`. Cheaper options are `claude-sonnet-5-5` and `claude-haiku-5-5`. Use the **exact IDs** with no date suffix.
- On Opus 5.5, thinking is always adaptive and cannot be disabled. Control depth and cost with `output_config.effort` (`low`…`max`; Opus 5.5 defaults to `medium`). Use `low` for chat and `high` for code-change jobs.
- **Streaming** avoids HTTP timeouts on long outputs. `stream.finalMessage()` gives the full message at the end.
- Always check `stop_reason`: `end_turn`, `tool_use`, `max_tokens`, or **`refusal`** (show "The agent declined this request", and do not treat it as an error loop).
- **Forced `tool_choice` (`any`/`tool`) returns a 400 on Opus 5.5 and Sonnet 5.5.** Use `tool_choice: auto` and tell the agent in the prompt to call `propose_change`. Put `strict: true` on the tool definitions.
- Assistant-message **prefill is not supported** on current models. Use instructions or structured outputs instead.
- The system prompt and the tool list are stable for each agent, so put a `cache_control` breakpoint after them. Prompt caching cuts the cost of repeated turns.

The browser renders model output as **text or sanitized Markdown** (DOMPurify). Never inject raw HTML from the model, which would be an XSS risk on an admin page.

## 4. Code-change jobs (long): background function + polling

A job ("add a Spanish translation of the match list") may take many tool turns and several minutes. That does not fit in 60 s, so:

1. `POST /api/agent/jobs` (synchronous, fast): authenticate, rate-limit and insert an `agent_jobs` row (`status = 'queued'`). Then invoke the background function, for example with `fetch(new URL('/.netlify/functions/agent-job-background', req.url), { method: 'POST', body: JSON.stringify({ jobId }), headers: { 'x-internal-secret': process.env.INTERNAL_JOB_SECRET } })`. Return `{ jobId }`.
2. `agent-job-background` (**15 min limit**, client gets `202`) runs the **tool loop** with `effort: 'high'`. After each turn it appends events (`thinking…`, `read src/routes/matches.tsx`, `proposal ready`) to `agent_job_events` and updates `agent_jobs.status`.
3. The page polls `GET /api/agent/jobs/:id` every 2 s. (Supabase Realtime is not used in v1, so the CSP needs no `wss://` source.)

Tools the agent gets (all executed **inside the function**, never by the browser):

| Tool | Does | Guard |
|---|---|---|
| `list_files(prefix)` | Lists files in the source snapshot bundled into the function at build time (`included_files`: allow-listed paths only) | No GitHub call, no token (decision D4) |
| `read_file(path)` | Reads a file from the same bundled snapshot (the code of the current production deploy, commit `COMMIT_REF`) | 200 KB max |
| `propose_change({ title, rationale, files:[{path, action: create\|update\|delete, content}] })` | **Saves a proposal.** Does not commit. | Allow-list, size and secret checks (section 7). Stores `baseSha` and each file's current blob `sha`. |

Loop limits: at most 25 tool calls and 12 minutes per job (stop cleanly before 15). Use `max_tokens` of about 16k per turn and an optional task budget. **As built (v1, ADR 0003):** no Blobs and no pause/continue. A job that reaches 12 minutes ends `failed` ("time limit") and the admin starts a narrower one. The `paused` status stays in the schema for later. (Original plan, for when it is revisited: save the conversation to Blobs (`getStore('agent-jobs').setJSON(jobId, state)`), mark the job `paused`, and offer a **Continue** button that starts a fresh background invocation from the saved state.)

Make the background handler **idempotent** (check `status` before starting), because a failed background invocation may be retried by the platform **(to verify the current retry policy in the Netlify docs)**.

*Alternative to consider later:* Claude **Managed Agents** (Anthropic hosts the loop and a sandbox, so there is no 15-minute ceiling on Netlify's side). It is in beta, bills session runtime on top of tokens, and keeps session history. The Netlify-native design above has fewer moving parts for v1.

## 5. Approve → commit → redeploy

The proposal is stored **server-side** (`agent_proposals` table: id, job_id, agent_id, title, rationale, base_sha, files jsonb, diff text, status `pending|approved|rejected|stale|committed`, created_by, approved_by, commit_sha). The UI shows a server-computed unified diff (with `diff` / jsdiff). Render it as escaped text.

`POST /api/agent/proposals/:id/approve` sends **only the ID**. The function never accepts file contents from the browser at approval time, so nobody can swap the contents between review and commit. Then:

1. `requireAdmin` (signed-in user with `role = 'admin'`. MFA is a future improvement, D5).
2. **Deploy budget (D3, D16):** call `deploys_this_month()`, which counts **every** production deploy in `deploy_log` (human pushes too, written by the `deploy-succeeded` event function). Refuse with a clear message at **8 or more** (80% of the 10-deploy budget), or when the admin has set this month's `credits_over_80` flag.
3. Claim the proposal (`pending` → `approved` in one conditional update; not pending → refuse). Then **re-check the budget**: count the proposals in flight (status `approved`, this one included) first, then re-read the deploy count, and refuse (status back to `pending`) when count + in flight > 8 or the count can't be read. This stops two approvals at 7 from both committing (security review 2026-12-13).
4. **Re-validate** every file against the allow-list, size and secret rules. Rules may have changed since the proposal was made.
5. Check for conflicts: for each file, compare its current blob SHA on `main` with the one stored at proposal time. If any differs, mark the proposal `stale` and ask the agent to redo it.
6. Commit all files **atomically** with the Git Database API:
   ```
   GET   /repos/{o}/{r}/git/ref/heads/main                → parent commit sha
   GET   /repos/{o}/{r}/git/commits/{parent}              → base tree sha
   POST  /repos/{o}/{r}/git/trees   { base_tree, tree: [ {path, mode:'100644', type:'blob', content}, {path, mode:'100644', type:'blob', sha:null} /*delete*/ ] }
   POST  /repos/{o}/{r}/git/commits { message, tree, parents:[parent], author:{name:'WatchParty Agent Console', email:'agents@…'} }
   PATCH /repos/{o}/{r}/git/refs/heads/main { sha: newCommit, force: false }   ← fails if main moved: retry from step 4
   ```
   For a **single** file you can instead use `PUT /repos/{o}/{r}/contents/{path}` with `message`, base64 `content`, and the current `sha` (the `sha` is **required when updating** an existing file).
7. Commit message: `agent(<agentId>): <title>` plus a trailer such as `Approved-by: <admin email>` and `Proposal: <id>`.
8. Save `commit_sha` and `status = 'committed'` and write an audit log row. Netlify's Git integration builds and deploys automatically. Show the deploy link and the "new version available" prompt (doc 04).

**Decision D2: v1 commits straight to `main`.** Later option (see Future improvements in decisions.md): commit to a branch `agent/<proposalId>`, then open a pull request. Netlify builds a **Deploy Preview**, and the admin merges after looking at it. The same code works with `heads/agent/<id>` instead of `heads/main`.

## 6. Security design

### Login gate
- `/admin/*` routes are hidden in the UI for non-admins and for admins signed in with a password (D23: admin needs Google), but **the real gate is in every function**. The UI is advisory, the function decides.
- **Function auth rule (D22).** Every Netlify Function that acts for a user checks the user **on every request** with `netlify/functions/_shared/auth.ts`:
  1. Read `Authorization: Bearer <access token>` (the supabase-js session's `access_token`, sent by the browser). Missing or malformed → **401**.
  2. Verify it with `supabaseAdmin.auth.getUser(token)`, which asks Supabase Auth and so also rejects deleted or banned users. **Never** use `getSession()` on the server ("must not be trusted"), and never decode the JWT without verifying it. Any `error` or no `user` → **401**.
  3. Load `profiles.role` for `user.id` with the service-role client. Don't read the role from the JWT or from `user_metadata`, which the user can edit. No profile, or a DB error → **401** (fail closed; the caller has no usable account).
  4. `requireAdmin` additionally requires `role === 'admin'`, else **403**. Don't cache the role between requests, so a demotion in the SQL editor takes effect immediately.
  4b. **Google only for admin (D23, F7).** `requireAdmin` also requires that the session was signed in with Google: the verified access token's `amr` claim includes `method: 'oauth'`, and the user has a `google` identity. A password session of an admin account gets **403**. (The token is decoded only after `getUser` has verified it. Exact `amr` values and their behaviour after a token refresh: **to verify**.)
  5. Every 401/403 (and every per-user response) sends `Cache-Control: no-store` and a generic JSON body (`{"error":"unauthorized"}` / `{"error":"forbidden"}`). No token, no Supabase error text.
  ```ts
  // _shared/auth.ts  (supabaseAdmin = createClient(url, SERVICE_ROLE, { auth: { persistSession: false, autoRefreshToken: false } }))
  const deny = (status: 401 | 403) => new Response(JSON.stringify({ error: status === 401 ? 'unauthorized' : 'forbidden' }),
    { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  export async function requireUser(req: Request) {
    const m = /^Bearer ([A-Za-z0-9._-]+)$/.exec(req.headers.get('authorization') ?? '');
    if (!m) throw deny(401);
    const { data, error } = await supabaseAdmin.auth.getUser(m[1]);          // verified by Supabase Auth
    if (error || !data?.user) throw deny(401);
    const { data: p, error: e2 } = await supabaseAdmin.from('profiles').select('role').eq('id', data.user.id).single();
    if (e2 || !p) throw deny(401);                                            // fail closed: no usable account
    return { user: data.user, role: p.role as 'fan' | 'owner' | 'admin', token: m[1] };
  }
  export async function requireAdmin(req: Request) {
    const u = await requireUser(req);
    if (u.role !== 'admin') throw deny(403);
    // D23 (F7): admin needs a Google session. Safe to decode: getUser() verified this token above.
    const claims = JSON.parse(Buffer.from(u.token.split('.')[1], 'base64url').toString());
    const viaGoogle = (claims.amr ?? []).some((a: { method?: string }) => a.method === 'oauth');
    if (!viaGoogle || !u.user.identities?.some((i) => i.provider === 'google')) throw deny(403);
    return u;
  }
  ```
- **Exceptions (no user token):** `GET /api/matches` (public and CDN-cached; it must not read `Authorization` or vary by user); `refresh-matches` (scheduled) and `refresh-matches-background`, `agent-job-background` (started internally, they require `INTERNAL_JOB_SECRET`, compared in constant time, and return 401 without it); `deploy-succeeded` (Netlify event; how to verify its origin is **to verify**, D16). Every other function, now or later, uses `requireUser`/`requireAdmin`.
- **No MFA in v1 (D5).** Future improvement: require Supabase Auth MFA (TOTP) and check that the token's `aal` claim is `aal2` before chat, jobs and approvals.
- Tokens travel in the `Authorization` header, not cookies, so classic CSRF does not apply. Still, reject cross-origin requests by checking `Origin`.

### GitHub token
- Create a **fine-grained personal access token** with: *Repository access* → **Only select repositories → `truesaco/WatchParty`**; *Permissions* → **Contents: Read and write** (Metadata: read is added automatically). **Nothing else.**
- Do **not** grant **Workflows**. GitHub requires the Workflows permission to create or update files under `.github/workflows`, so this also stops an agent from adding a CI workflow that could exfiltrate secrets.
- Set an **expiration** (for example 90 days) and a calendar reminder to rotate it.
- **One token only (D4):** `GITHUB_TOKEN`, read by `agent-approve` and nothing else. Agent jobs read the bundled snapshot instead of GitHub, so a bug or prompt injection in the job loop has no token to misuse.
- If `main` has branch protection requiring PRs, the direct-commit flow fails. Use the branch + PR option in that case.

### Path allow-list (enforced at proposal **and** at approval)

```ts
const ALLOW = ['src/**', 'public/**', 'docs/**', 'tests/**', 'index.html'];
const DENY  = [
  '.github/**', '.claude/**', '.env*', '**/*.pem', '**/*.key',
  'netlify.toml', 'netlify/**',            // agents cannot edit functions, including their own guardrails
  'package.json', 'package-lock.json', 'pnpm-lock.yaml',   // no new dependencies (supply chain)
  'supabase/**',                           // schema and RLS changes go through a human
  'public/_headers', 'public/_redirects', 'scripts/**',
  'docs/decisions.md', 'docs/scripts/**',  // D19: binding decisions and scripts people run; docs-only commits skip the build
];
function checkPath(p: string) {
  if (!/^[\w\-./]+$/.test(p) || p.startsWith('/') || p.includes('..') || p.includes('//')) throw 'bad path';
  const n = path.posix.normalize(p);
  if (DENY.some(g => picomatch(g)(n)) || !ALLOW.some(g => picomatch(g)(n))) throw `path not allowed: ${n}`;
}
```

Other content checks: at most 20 files per proposal and 200 KB per file; UTF-8 text only; reject content matching secret patterns (`sk-ant-`, `github_pat_`, `ghp_`, `sb_secret_`, `eyJhbGciOi…` JWTs, `SUPABASE_SERVICE_ROLE`), and reject any `VITE_`/`PUBLIC_` variable whose name suggests a secret.

The key idea is that **agents can never change the code that enforces these rules** (`netlify/**`), the agent definitions (`.claude/**`) or the build and deploy config.

### No secrets in the browser
- `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `SUPABASE_SERVICE_ROLE_KEY` and `INTERNAL_JOB_SECRET` exist only as Netlify environment variables scoped to **Functions** and marked secret.
- `ANTHROPIC_API_KEY` and `GITHUB_TOKEN` are set in the **Production** context only (D21). Deploy Previews and branch deploys don't have them, so the console is off there. In v1 they aren't set at all (D20).
- The browser receives agent names and personalities, streamed text, diffs and statuses. Never system prompts, tokens or raw API errors (log them server-side and return a generic message).
- `npm run build` scans `dist/` for key patterns and fails the build on a hit (doc 05 §4; no CI in v1, D17).

### v1: chat, jobs and Approve are off until the keys are added (D20)
v1 ships with no `ANTHROPIC_API_KEY` and no `GITHUB_TOKEN`. Every agent function still runs `requireAdmin` first, so strangers get 401/403 as usual. Then:
- `agent-chat` and `agent-job-start` return `503 {"error":"agent_console_disabled"}` when `ANTHROPIC_API_KEY` is missing, before quotas or any Claude call. Create the Anthropic client inside the handler after this check, not at module load.
- `agent-approve` returns the same 503 when `GITHUB_TOKEN` is missing, before the deploy-budget check or any GitHub call.
- The agent-list response includes `features: { chat: Boolean(ANTHROPIC_API_KEY), approve: Boolean(GITHUB_TOKEN) && Boolean(ANTHROPIC_API_KEY) }` (no proposals can exist without the Claude key). Booleans only, never the values. The UI shows the agent list, a "Chat is off: no Claude API key" note, and a disabled Approve button.
- To turn it on, see D20: spend limit first, then the keys in Production only, then one redeploy.

### Rate limits and cost controls
- Per admin: for example **30 chat turns/hour**, **10 jobs/day**, **20 approvals/day**. Store counters in Supabase with an atomic RPC (`insert … on conflict do update set count = count + 1 returning count`). Blob writes are not atomic counters.
- Per request: `max_tokens` caps, a history cap of 30 messages, at most 25 tool calls per job, and a 12-minute job cap.
- Set a monthly **spend limit** on the Anthropic Console workspace used by this key.
- Netlify **deploy budget**: at most 10 production deploys per month on the Free plan (D3). Every app-changing push is a deploy. `deploy-succeeded` logs each one, and the approve function stops at 8 (80%, D16).

### Prompt injection
Agents read repository files, and later possibly user content such as venue names and specials. Treat everything an agent reads as **data**. The defenses are structural, not prompt-based: the job loop has **no token and no network tools** (it reads the bundled snapshot, D4), the allow-list is re-checked at approval, a human reviews every diff, and no secrets are in the agent's context.

### Audit
Write an `agent_audit` table row for every chat start, job, proposal, approval and rejection: who, when, agent, model, token usage (`usage.input_tokens`, `usage.output_tokens`) and commit SHA.

## 7. Data tables for the console (add to the Supabase migration)

```sql
create table public.agent_jobs (
  id uuid primary key default gen_random_uuid(),
  agent_id text not null, task text not null,
  status text not null default 'queued' check (status in ('queued','running','paused','done','failed')),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create table public.agent_job_events (
  id bigint generated always as identity primary key,
  job_id uuid references public.agent_jobs(id) on delete cascade,
  kind text not null, message text, created_at timestamptz default now()
);
create table public.agent_proposals (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references public.agent_jobs(id), agent_id text not null,
  title text not null, rationale text, base_sha text not null, files jsonb not null, diff text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','stale','committed')),
  approved_by uuid references public.profiles(id), commit_sha text,
  created_at timestamptz default now()
);
alter table public.agent_jobs enable row level security;
alter table public.agent_job_events enable row level security;
alter table public.agent_proposals enable row level security;
create policy "admin read jobs"      on public.agent_jobs       for select to authenticated using ((select public.is_admin()));
create policy "admin read events"    on public.agent_job_events for select to authenticated using ((select public.is_admin()));
create policy "admin read proposals" on public.agent_proposals  for select to authenticated using ((select public.is_admin()));
-- No insert or update policies: only functions using the service-role key write these tables.

-- Audit log (§6): one row per chat start, job, proposal, approval and rejection.
create table public.agent_audit (
  id            bigint generated always as identity primary key,
  actor         uuid references public.profiles(id),
  action        text not null check (action in ('chat','job','proposal','approve','reject')),
  agent_id      text, model text, input_tokens int, output_tokens int,
  proposal_id   uuid references public.agent_proposals(id), commit_sha text,
  created_at    timestamptz not null default now()
);

-- Per-admin rate limits (§6): an atomic counter per user, kind and time window.
create table public.agent_usage (
  user_id       uuid not null references public.profiles(id) on delete cascade,
  kind          text not null check (kind in ('chat','job','approve')),
  window_start  timestamptz not null,          -- start of the hour (chat) or Eastern day (jobs, approvals)
  count         int not null default 0,
  primary key (user_id, kind, window_start)
);
create function public.bump_usage(p_user uuid, p_kind text, p_window timestamptz) returns int
language sql security definer set search_path = '' as $$
  insert into public.agent_usage (user_id, kind, window_start, count) values (p_user, p_kind, p_window, 1)
  on conflict (user_id, kind, window_start) do update set count = public.agent_usage.count + 1
  returning count;
$$;

-- Deploy budget (D3, D16): every production deploy, written by the deploy-succeeded event function.
create table public.deploy_log (
  deploy_id     text primary key,              -- Netlify deploy ID: a repeated event is not counted twice
  commit_ref    text,
  context       text not null,                 -- only 'production' rows are written
  created_at    timestamptz not null default now()
);
create table public.deploy_budget (
  month           date primary key,            -- first day of the month (Eastern time)
  credits_over_80 boolean not null default false,  -- set by an admin after the weekly dashboard check (D3 rule 4)
  set_by          uuid references public.profiles(id),
  updated_at      timestamptz not null default now()
);
create function public.deploys_this_month() returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.deploy_log
   where context = 'production'
     and created_at >= (date_trunc('month', now() at time zone 'America/New_York') at time zone 'America/New_York');
$$;
create function public.admin_set_credits_over_80(p_over boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.deploy_budget (month, credits_over_80, set_by)
  values (date_trunc('month', now() at time zone 'America/New_York')::date, p_over, (select auth.uid()))
  on conflict (month) do update set credits_over_80 = excluded.credits_over_80,
                                    set_by = excluded.set_by, updated_at = now();
end $$;

alter table public.agent_audit   enable row level security;
alter table public.agent_usage   enable row level security;
alter table public.deploy_log    enable row level security;
alter table public.deploy_budget enable row level security;
create policy "admin read audit"  on public.agent_audit   for select to authenticated using ((select public.is_admin()));
create policy "admin read deploys" on public.deploy_log   for select to authenticated using ((select public.is_admin()));
create policy "admin read budget" on public.deploy_budget for select to authenticated using ((select public.is_admin()));
-- agent_usage has no policy: only the service role reads and writes it.
-- Counters and the deploy count are for the functions only (the console gets "deploys left" from them).
revoke execute on function public.bump_usage, public.deploys_this_month from public, anon, authenticated;
revoke execute on function public.admin_set_credits_over_80 from public, anon;
```

**Added by migration `20261213000000_admin_google_deploy_count.sql` (D23, D24):**
- `deploys_this_month()` now returns the **larger** of this month's production `deploy_log` rows and this month's `agent_proposals` with status `committed` (Eastern time). `agent_proposals.committed_at` is stamped by a trigger; functions never set it.
- `deploy_budget.deploy_log_verified` (admin flag, set with `admin_set_deploy_log_verified(bool)`).
- `deploy_status()` → jsonb `{ used, limit: 10, stop_at: 8, source: 'deploy_log' | 'approvals', credits_over_80 }`. **Service role only** (no caller check). `agent-list` and `agent-approve` call it with the service-role client **after** `requireAdmin`, so the console shows exactly the numbers Approve enforces. Approve refuses when `used >= stop_at` or `credits_over_80`, and also when the call fails (fail closed).
- `admin_deploy_status()` → the same jsonb for a signed-in Google-session admin (`is_admin()`), executable by `authenticated`. It does not work with the service role (`auth.uid()` is null there).

## 8. Build checklist for the console

- [ ] `scripts/build-agents.mjs` generates `generated/agents.json`, and the build fails if an agent's `model` is not in the allow-list.
- [ ] `requireAdmin` in every `/api/agent/*` function (MFA later, D5). Covered by a test: a non-admin gets 403.
- [ ] The chat stream works on iPhone Safari (SSE through `fetch` + `ReadableStream`).
- [ ] Jobs: 12-minute deadline ends the job cleanly (`failed`, no pause in v1, ADR 0003), idempotent restart (queued → running claim).
- [ ] Approve: deploy-budget check (stops at 8 deploys, D16), stale detection, atomic multi-file commit to `main`, audit row, deploy link.
- [ ] `deploy-succeeded` writes one `deploy_log` row per production deploy and ignores other contexts and repeated deploy IDs.
- [ ] Console off without keys (D20): chat and jobs return 503 with no Claude call when `ANTHROPIC_API_KEY` is missing; Approve returns 503 with no GitHub call when `GITHUB_TOKEN` is missing; the agent list still loads and shows `features`.
- [ ] `ANTHROPIC_API_KEY` and `GITHUB_TOKEN` set in the Production context only when they're added (D21).
- [ ] Allow-list unit tests cover traversal (`../`, `%2e%2e`, absolute paths, `netlify/functions/agent-approve.mts`, `.github/workflows/x.yml`) and the D19 entries (`docs/decisions.md`, `docs/scripts/check-thesportsdb.sh`).
- [ ] Secret scan of `dist/` inside `npm run build`, so a hit fails the Netlify build (no GitHub Actions CI in v1, D17).
- [ ] Auth (D22): the full auth build checklist, including the shared `requireUser`/`requireAdmin`, the Supabase settings, env vars, redirect URLs and custom SMTP, is in doc 07 §4 "Auth build checklist". Console-specific: every `/api/agent/*` function passes the 401/403 matrix in doc 07 §2, and a missing profile returns 401.
