#!/usr/bin/env bash
# Example 1: prove the [build] ignore rule skips docs/knowledge-only commits and builds app commits.
# Netlify runs the ignore command with CACHED_COMMIT_REF (last built) and COMMIT_REF (new); exit 0 = SKIP.
# Run: bash knowledge/netlify-engineer/examples/01-ignore-rule-test.sh
set -euo pipefail
IGNORE='git diff --quiet $CACHED_COMMIT_REF $COMMIT_REF -- . '"':(exclude)docs' ':(exclude).claude' ':(exclude)CLAUDE.md' ':(exclude)*.md' ':(exclude)knowledge' ':(exclude)supabase'"
tmp=$(mktemp -d); cd "$tmp"; git init -q; git config user.email t@example.test; git config user.name t
mkdir -p src docs knowledge/x .claude/agents; echo a > src/app.js; echo d > docs/a.md; git add -A; git commit -qm base
check() { # $1 = description, $2 = expected (skip|build)
  export CACHED_COMMIT_REF=$(git rev-parse HEAD~1) COMMIT_REF=$(git rev-parse HEAD)
  if bash -c "$IGNORE"; then got=skip; else got=build; fi
  printf '%-40s -> %s\n' "$1" "$got"; [ "$got" = "$2" ] || { echo "FAIL: expected $2"; exit 1; }
}
echo more >> docs/a.md; git commit -qam docs;                                              check "docs/ only" skip
echo 'x' > knowledge/x/ex.mjs; git add -A; git commit -qm k;                               check "knowledge/ (.mjs) only" skip
echo '# a' > .claude/agents/a.md; echo n > CLAUDE.md; echo r > README.md; git add -A; git commit -qm c; check ".claude/, CLAUDE.md, README.md" skip
mkdir -p supabase/migrations; echo 'create table t();' > supabase/migrations/1.sql; git add -A; git commit -qm mig; check "supabase/ only (D23)" skip
echo s >> supabase/migrations/1.sql; echo c >> src/app.js; git commit -qam both;           check "supabase/ + src/" build
echo b >> src/app.js; git commit -qam app;                                                 check "src/ change" build
echo n >> docs/a.md; echo t > netlify.toml; git add -A; git commit -qm mix;                check "docs + netlify.toml" build
echo "OK: ignore rule behaves as D3 requires"; rm -rf "$tmp"
