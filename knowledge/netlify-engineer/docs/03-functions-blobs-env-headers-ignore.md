# Functions, background functions, Blobs, environment variables, headers, ignore builds

Sources (official pages; their content could not be re-fetched into this folder on 2026-12-12 because docs.netlify.com is outside this environment's network allow-list, so these facts come from the WatchParty research of the same pages done on 2026-12-12 and recorded in docs/05-architecture.md):
- https://docs.netlify.com/build/functions/get-started/ and https://docs.netlify.com/build/functions/overview/
- https://docs.netlify.com/build/functions/background-functions/
- https://docs.netlify.com/build/data-and-storage/netlify-blobs/
- https://docs.netlify.com/build/environment-variables/overview/
- https://docs.netlify.com/manage/routing/headers/
- https://docs.netlify.com/build/configure-builds/ignore-builds/
Retrieved: 2026-12-12 (via docs/05). Re-verify against the live pages before changing limits; Netlify publishes Markdown versions by appending `.md` to a docs URL ("Markdown versions of any documentation page are available by appending `.md` to its URL", seen on the scheduled-functions page).

## Function types and limits

| Type | How | Limit |
|---|---|---|
| Synchronous | `netlify/functions/name.mts`: `export default async (req: Request, context: Context) => Response`; `export const config = { path: "/api/x" }` | 60 s |
| Streaming | return a `Response` whose body is a `ReadableStream` | 60 s, 20 MB |
| Background | file name ends in `-background`; caller gets **202** immediately, no body | 15 min |
| Scheduled | `export const config = { schedule: "..." }` | 30 s, published deploys only |

## Blobs

```js
import { getStore } from "@netlify/blobs";
const store = getStore("tsdb");
await store.setJSON("round-4328-15", data);
const cached = await store.get("round-4328-15", { type: "json" });
```
Key-value storage scoped to the site; use for raw API snapshots and paused job state. Not a counter (no atomic increment) — counters live in Supabase.

## Environment variables

- Set in the Netlify UI/CLI with **scopes** (Builds, Functions, Runtime…) and **deploy contexts** (production, deploy previews, branch deploys); values can be marked **secret**.
- In functions read with `Netlify.env.get("NAME")` (or `process.env.NAME`). Only variables the bundler exposes (Vite: `VITE_` prefix) reach the browser — never put a secret behind that prefix.
- Changing an env var takes effect on the **next deploy**.

## Headers

```toml
[[headers]]
  for = "/*"
  [headers.values]
    Content-Security-Policy = "default-src 'self'; ..."
    X-Content-Type-Options = "nosniff"
    Referrer-Policy = "strict-origin-when-cross-origin"
```
(or a `_headers` file in the publish directory). **To verify:** how the two sources merge when both set headers on the same path. From 2026-12-13, the CSP lives only in the generated `dist/_headers` (see `04-headers-csp-and-auth-routes.md`). Also to verify: whether `[[headers]] for = "/auth/*"` applies to SPA-rewritten routes (same note, §3). Functions set their own response headers, e.g. `Netlify-CDN-Cache-Control: public, durable, max-age=300, stale-while-revalidate=3600`.

## Ignore builds

`[build] ignore = "<shell command>"`: exit code **0 = skip** the build, 1 = build. Netlify provides `$CACHED_COMMIT_REF` (last built commit) and `$COMMIT_REF` (current). WatchParty rule (doc 05):

```toml
[build]
  ignore = "git diff --quiet $CACHED_COMMIT_REF $COMMIT_REF -- . ':(exclude)docs' ':(exclude).claude' ':(exclude)CLAUDE.md' ':(exclude)*.md' ':(exclude)knowledge' ':(exclude)supabase'"
```
