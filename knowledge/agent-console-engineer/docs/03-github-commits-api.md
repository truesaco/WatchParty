# GitHub REST: contents API, Git Data API (atomic multi-file commit), fine-grained tokens

Sources:
- https://docs.github.com/en/rest/repos/contents , https://docs.github.com/en/rest/git/trees , https://docs.github.com/en/rest/git/commits , https://docs.github.com/en/rest/git/refs (operation definitions from GitHub's official OpenAPI description: https://github.com/github/rest-api-description/blob/main/descriptions/api.github.com/api.github.com.json)
- https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens (source: https://github.com/github/docs/blob/main/content/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens.md)
Retrieved: 2026-12-12

Headers for every call: `Accept: application/vnd.github+json`, `Authorization: Bearer <token>`, `X-GitHub-Api-Version: <date version>`.

## Single file: contents API

- `GET /repos/{owner}/{repo}/contents/{path}?ref=main` → `{ sha, content (base64), ... }`. Full features for files ≤ 1 MB; 1–100 MB only with `raw`/`object` media types.
- `PUT /repos/{owner}/{repo}/contents/{path}` — required `message`, `content` ("The new file content, using Base64 encoding."); `sha` "**Required if you are updating a file**. The blob SHA of the file being replaced."; optional `branch`, `committer`, `author`. Responses 200/201/404/409/422.
- Note from the spec: using this endpoint and "Delete a file" in parallel conflicts — call them serially.

## Several files in ONE commit: Git Data API

1. `GET /repos/{owner}/{repo}/git/ref/heads/main` → `object.sha` (head commit).
2. `GET /repos/{owner}/{repo}/git/commits/{sha}` → `tree.sha` (base tree).
3. `POST /repos/{owner}/{repo}/git/trees` — required `tree[]`; `base_tree` = base tree SHA. Each entry: `path`, `mode` (`100644` file, `100755` executable, `040000` subdirectory, `160000` submodule, `120000` symlink), `type` (`blob`|`tree`|`commit`), and **either** `sha` **or** `content` ("Using both ... will return an error"). "If the value [of sha] is `null` then the file will be deleted."
4. `POST /repos/{owner}/{repo}/git/commits` — required `message`, `tree`; `parents: [headSha]` ("If omitted or empty, the commit will be written as a root commit").
5. `PATCH /repos/{owner}/{repo}/git/refs/heads/main` — required `sha`; `force`: "Leaving this out or setting it to `false` will make sure you're not overwriting work." A non-fast-forward update fails (422) — WatchParty treats that as "main moved: re-check proposal".

## Fine-grained personal access token

- "Each token is limited to access resources owned by a single user or organization." "Each token can be further limited to only access specific repositories". Permissions are fine-grained.
- Create: Settings → Developer settings → Fine-grained tokens; set **Expiration** (default 30 days via URL param; 1–366 or none), **Resource owner**, **Repository access → Only select repositories**, **Permissions**. "You should choose the minimal repository access that meets your needs."
- Repository permission `contents`: `read`, `write` — needed for all calls above. `workflows`: `write` is a **separate** permission needed to change `.github/workflows/*`; WatchParty does not grant it, so agents cannot edit CI even if the path allow-list failed.
- Limitations include: cannot call the Checks API, cannot access Packages, cannot access multiple organizations at once.
- "Personal access tokens are like passwords". WatchParty: `GITHUB_TOKEN` lives only in Netlify env vars, used only by `agent-approve` (D4); rotate before expiry.
