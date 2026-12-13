-- ============================================================================
-- promote-admin.sql  --  RUN BY HAND in the Supabase SQL editor (D21, D22).
-- ============================================================================
-- WARNING 1: An admin has FULL access: all venues, Featured, matches, every
--            profile, and the Agent Console (which can commit to `main`).
--            Promote only people you trust completely.
-- WARNING 2: DO NOT COMMIT A REAL EMAIL ADDRESS. This file is in git and the
--            repo may be public. Keep the placeholder 'you@example.com' here,
--            type the real address only in the SQL editor, and never save it back.
-- WARNING 3: This is the ONLY way to create or remove an admin. The
--            admin_set_role() RPC refuses to grant, change or remove admin.
-- WARNING 4: The person must have signed up first, so that an auth.users row and a profile
--            exist, AND must have signed in with Google at least once (D23: admin pages and
--            admin actions need a Google session; the script refuses without a 'google'
--            identity). Sign-up always creates role 'fan'. Metadata can never grant a role.
-- Runs as the `postgres` role in the SQL editor (bypasses RLS and column grants).
-- WARNING 5: SAFETY SWITCHES. This script refuses to promote until you have read the
--            login identities in step 2 and set `confirmed` to true in step 1.
--            It ends with `rollback;` (nothing is saved). After you check the output,
--            change the last line to `commit;` and run it again.
-- ============================================================================

begin;

-- 1. SETTINGS. Edit ONLY this line in the editor (never save it back).
--    email     = the person's address (Google users: the Google email).
--    confirmed = leave false on the first run. Set true only after step 2 shows that
--                every 'email' identity was created by the person themselves.
create temp table promote_target on commit drop as
  select 'you@example.com'::text as email,      -- <-- replace in the editor only
         false::boolean          as confirmed;  -- <-- true only after checking step 2

-- 2. IDENTITIES: every way this person can log in. Read the result.
--    provider 'email'  = a password login. If someone ELSE created it (someone who knew the
--                        address before the person signed up with Google), they hold a
--                        password for an admin account. Do not promote unless it is the person's own.
--    provider 'google' = Google login. Fine.
select i.provider, i.created_at, i.identity_data ->> 'email' as identity_email
  from auth.identities i
  join auth.users u on u.id = i.user_id
  join promote_target t on lower(u.email) = lower(t.email)
 order by i.created_at;

-- 3. BEFORE: look at the row. Expect exactly 1 row. Zero rows = the user
--    has not signed up yet, or the email is different (Google users: use the Google email).
select u.id, u.email, p.role, p.display_name
  from auth.users u
  join public.profiles p on p.id = u.id
  join promote_target t on lower(u.email) = lower(t.email);

-- 4. GUARD + PROMOTE. Raises an error (and promotes nobody) if the person has an
--    'email' identity and `confirmed` is still false.
do $$
declare
  v_id uuid;
  v_confirmed boolean;
  v_has_email_identity boolean;
  v_has_google_identity boolean;
begin
  select u.id, t.confirmed into v_id, v_confirmed
    from auth.users u join promote_target t on lower(u.email) = lower(t.email);
  if v_id is null then
    raise exception 'No user with that email. They must sign up first.';
  end if;
  select exists (select 1 from auth.identities where user_id = v_id and provider = 'email')
    into v_has_email_identity;
  -- D23: admin pages and admin actions need a Google session (is_admin() checks the token's amr). An admin
  -- without a Google identity could never use the role, so refuse until the person has signed in with Google once.
  select exists (select 1 from auth.identities where user_id = v_id and provider = 'google')
    into v_has_google_identity;
  if not v_has_google_identity then
    raise exception 'REFUSED (D23): this user has no Google identity. Admins sign in with Google. Ask them to use Continue with Google once (same email), then run this again.';
  end if;
  if v_has_email_identity and not v_confirmed then
    raise exception 'REFUSED: this user has an email (password) identity. Check step 2: did the person create it themselves? If yes, set confirmed to true in step 1 and run again.';
  end if;
  update public.profiles set role = 'admin' where id = v_id;
  if v_has_email_identity then
    raise notice 'PROMOTED. This person has a password login: tell them to reset their password now (Forgot password) so no one else knows it.';
  end if;
end $$;

-- 5. AFTER: confirm the change, and list all admins (there should be very few).
select u.id, u.email, p.role
  from auth.users u
  join public.profiles p on p.id = u.id
  join promote_target t on lower(u.email) = lower(t.email);

select u.email, p.role from public.profiles p join auth.users u on u.id = p.id where p.role = 'admin';

-- AFTER PROMOTION: if step 2 listed an 'email' identity, the person must reset their
-- password (Forgot password on the login page) before they use the admin account.

-- Nothing is saved while this says rollback.
-- >>> change to `commit;` after checking the output, then run the whole script again. <<<
rollback;

-- ============================================================================
-- DEMOTE (commented out on purpose). Uncomment, replace the email, run, re-comment.
-- Demotes to 'fan'. If the person still owns venues, set 'owner' instead.
-- Never leave zero admins: check the list above first.
-- ============================================================================
-- begin;
-- select u.id, u.email, p.role from auth.users u join public.profiles p on p.id = u.id
--  where lower(u.email) = lower('you@example.com');
-- update public.profiles p set role = 'fan'   -- or 'owner'
--   from auth.users u
--  where u.id = p.id and lower(u.email) = lower('you@example.com')
-- returning p.id, p.role;
-- commit;
