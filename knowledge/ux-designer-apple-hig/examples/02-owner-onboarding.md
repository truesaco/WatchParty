# Worked example 2: bar owner lists their first match (HIG-aligned, EN/ES)

Entry: profile menu → "**List my bar**" (fans never see owner setup in onboarding).

1. **Sign in** sheet: email → "Send link" (magic link). Copy: "We'll email you a sign-in link. No password." / "Te enviaremos un enlace para entrar. Sin contraseña."
2. **Your bar** form (one screen, grouped): Name, Address (autocomplete), Phone (optional), "TVs with sound?" toggle default *off*. Primary "**Submit for review**", secondary "Cancel". Status after submit: "Pending review — we'll email you when it's live." Owners can still add matches while pending (they show after approval).
3. **My Bar** tab appears (4th tab, owners only). Empty state: "Add the matches you're showing" + button "**Add match**".
4. **Add match** form sheet: search field (league filter chips) → pick a match → per-match options: "Sound on" toggle, "Special" text (80 chars, counter), "Reserve tables" link (optional). Cancel · Save.
5. Confirmation: inline row in My Bar with "Edit" and swipe-to-delete (+ an explicit "Delete" button in edit mode for VoiceOver/Switch Control). Destructive button never primary; confirm with "Remove this match? Fans will no longer see your bar for it."
6. **Featured** upsell: after the first approved listing, a quiet card: "Want to appear first? Featured spots are set up by WatchParty — contact us." (No payments in v1; admin turns Featured on by hand.)

Checks: every control ≥ 44×44 pt; labels stay visible (no placeholder-only fields); errors next to the field and announced politely; all copy has es-US.
