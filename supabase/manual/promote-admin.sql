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
-- WARNING 4: The person must have signed up first (email+password or Google),
--            so that an auth.users row and a profile exist. Sign-up always
--            creates role 'fan'. Metadata can never grant a role.
-- Runs as the `postgres` role in the SQL editor (bypasses RLS and column grants).
-- ============================================================================

begin;

-- 1. BEFORE: look at the row first. Expect exactly 1 row. Zero rows = the user
--    has not signed up yet, or the email is different (Google users: use the Google email).
select u.id, u.email, p.role, p.display_name
  from auth.users u
  join public.profiles p on p.id = u.id
 where lower(u.email) = lower('you@example.com');     -- <-- replace in the editor only

-- 2. PROMOTE
update public.profiles p
   set role = 'admin'
  from auth.users u
 where u.id = p.id
   and lower(u.email) = lower('you@example.com')      -- <-- same email
returning p.id, p.role;

-- 3. AFTER: confirm the change, and list all admins (there should be very few).
select u.id, u.email, p.role
  from auth.users u
  join public.profiles p on p.id = u.id
 where lower(u.email) = lower('you@example.com');

select u.email, p.role from public.profiles p join auth.users u on u.id = p.id where p.role = 'admin';

-- If the numbers look right: commit. Otherwise: rollback;
commit;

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
