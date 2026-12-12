# Worked example: routing a hand-off to the next expert

## Hand-off received from supabase-engineer
```
## Hand-off
Status: done
Changed: supabase/migrations/0007_bar_count_view.sql, supabase/tests/0007_rls.sql
Decisions made: view is security_invoker; anon sees id, home, away, kickoff_utc, league, bar_count
Needs from others: security-engineer: review grant on view; frontend-engineer: use view name matches_with_bar_count
Risks / open questions: bar_count counts only approved venues — confirm with product
Verify by: psql -f docs/scripts/supabase-auth-stub.sql -f supabase/tests/0007_rls.sql
```

## Routing decisions
1. "Needs from others" names two agents → start **security-engineer** now. Keep the frontend instruction for Wave 2.
2. The open question is a product question → ask **marketplace-product-lead** in parallel with the security review.

## Delegation prompt sent to security-engineer
```
<goal>Review migration 0007 before it merges. You can veto.</goal>
<context>D1 (Supabase RLS on every table), D12 (no secrets client-side).
Previous hand-off (verbatim): ...pasted above...</context>
<instructions>
1. Read both files. Check the view runs as security_invoker and that anon gets only the listed columns.
2. Run the verify command.
3. Return only your hand-off note: verdict approve | changes-needed | veto, with reasons.
</instructions>
```
