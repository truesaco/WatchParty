-- ============================================================================
-- seed-demo-venues.sql  --  RUN BY HAND in the Supabase SQL editor (D9).
-- ============================================================================
-- Demo venues use MADE-UP names ending in " (Demo)" and is_demo = true. Never real bars.
-- WARNING: do not commit a real email. Keep the placeholder 'you@example.com' in git and
--          type your own admin email only in the SQL editor.
-- Prerequisite: the migrations are applied and that person has signed up (they become the owner).
-- The protect_venue_admin_columns trigger forces status 'pending' for anyone who is not an admin
-- or the service role, and the SQL editor is neither. So this script disables that one trigger
-- inside a transaction and re-enables it before COMMIT.
-- Before public launch, hide the demos:  update public.venues set status = 'hidden' where is_demo;
-- ============================================================================

begin;
alter table public.venues disable trigger venues_protect;

insert into public.venues (owner_id, name, address, city, sound_default, status, is_demo)
select u.id, v.name, v.address, v.city, v.sound_default, 'approved', true
  from auth.users u
 cross join (values
   ('La Cancha Social (Demo)', 'Brickell Ave & SE 8th St', 'Miami',            true),
   ('Gol Norte Sports Bar (Demo)', 'Las Olas Blvd & SE 2nd Ave', 'Fort Lauderdale', false)
 ) as v(name, address, city, sound_default)
 where lower(u.email) = lower('you@example.com');      -- <-- replace in the editor only

alter table public.venues enable trigger venues_protect;

select name, city, status, is_demo from public.venues where is_demo;   -- expect 2 rows
commit;
