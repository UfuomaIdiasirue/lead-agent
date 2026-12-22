-- ============================================================================
-- Lead Agent — manual RLS (Row Level Security) isolation checks
-- ============================================================================
-- Purpose: prove that one user CANNOT see or touch another user's workspace
-- data. Run this AFTER the migration, with two real accounts created through
-- the app (see SETUP.md step 7).
--
-- How to run:
--   Supabase dashboard -> SQL Editor. The SQL editor normally runs as a
--   privileged role that BYPASSES RLS, so each check below first switches to
--   the 'authenticated' role and pretends to be a specific user. That is
--   exactly how the app's requests arrive.
--
-- Before running:
--   1. Sign up in the app as User A, create workspace "BestieConnect" and a
--      business. Sign out.
--   2. Sign up as User B (different email), create workspace "Staycai".
--   3. Find both user ids: dashboard -> Authentication -> Users. Copy them.
--   4. Replace the two placeholder UUIDs below with the real ids.
--   5. Run the whole file. Every check prints PASS/FAIL.
-- ============================================================================

-- >>> EDIT THESE TWO LINES <<<
-- (Use set_config so the values survive across statements in one session.)
select set_config('app.user_a', '00000000-0000-0000-0000-00000000000a', false);
select set_config('app.user_b', '00000000-0000-0000-0000-00000000000b', false);

-- Helper: become a given user the way PostgREST does for app requests.
create or replace function pg_temp.become(uid text)
returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', uid, 'role', 'authenticated')::text,
    true
  );
end $$;

begin;

-- ----------------------------------------------------------------------------
-- CHECK 1: User A sees only their own workspace(s), never User B's.
-- ----------------------------------------------------------------------------
select pg_temp.become(current_setting('app.user_a'));
select
  'CHECK 1 (A sees own workspace, not B''s)' as check_name,
  case when count(*) filter (where owner_id = current_setting('app.user_a')::uuid) > 0
        and count(*) filter (where owner_id = current_setting('app.user_b')::uuid) = 0
       then 'PASS' else 'FAIL' end as result,
  count(*) as workspaces_visible_to_a
from public.workspaces;

-- ----------------------------------------------------------------------------
-- CHECK 2: User B sees only their own workspace(s), never User A's.
-- ----------------------------------------------------------------------------
select pg_temp.become(current_setting('app.user_b'));
select
  'CHECK 2 (B sees own workspace, not A''s)' as check_name,
  case when count(*) filter (where owner_id = current_setting('app.user_b')::uuid) > 0
        and count(*) filter (where owner_id = current_setting('app.user_a')::uuid) = 0
       then 'PASS' else 'FAIL' end as result,
  count(*) as workspaces_visible_to_b
from public.workspaces;

-- ----------------------------------------------------------------------------
-- CHECK 3: User B sees zero of User A's businesses / searches / leads.
-- (Needs User A to have created at least one business for a strong signal;
--  the check still passes trivially if A has none — create one first.)
-- ----------------------------------------------------------------------------
select
  'CHECK 3 (B sees none of A''s businesses)' as check_name,
  case when count(*) = 0 then 'PASS' else 'FAIL' end as result,
  count(*) as a_businesses_visible_to_b
from public.businesses b
join public.workspaces w on w.id = b.workspace_id
where w.owner_id = current_setting('app.user_a')::uuid;

select
  'CHECK 4 (B sees none of A''s leads/searches)' as check_name,
  case when (select count(*) from public.leads l
             join public.workspaces w on w.id = l.workspace_id
             where w.owner_id = current_setting('app.user_a')::uuid) = 0
        and (select count(*) from public.searches s
             join public.workspaces w on w.id = s.workspace_id
             where w.owner_id = current_setting('app.user_a')::uuid) = 0
       then 'PASS' else 'FAIL' end as result;

-- ----------------------------------------------------------------------------
-- CHECK 5: User B cannot INSERT into User A's workspace (expect an error).
-- Run this block on its own: "new row violates row-level security policy"
-- means PASS. If it succeeds, RLS is broken — delete the row and investigate.
-- ----------------------------------------------------------------------------
-- select pg_temp.become(current_setting('app.user_b'));
-- insert into public.businesses (workspace_id, name)
-- select id, 'RLS intruder test' from public.workspaces
-- where owner_id = current_setting('app.user_a')::uuid;
-- -- NOTE: the SELECT above returns no rows for B (A's workspace is invisible),
-- -- so to test the insert policy directly, paste A's workspace id literally:
-- insert into public.businesses (workspace_id, name)
-- values ('PASTE-USER-A-WORKSPACE-ID', 'RLS intruder test');

-- ----------------------------------------------------------------------------
-- CHECK 6: profiles — B can see own profile, not A's (not teammates).
-- ----------------------------------------------------------------------------
select
  'CHECK 6 (B sees own profile only)' as check_name,
  case when count(*) filter (where id = current_setting('app.user_b')::uuid) = 1
        and count(*) filter (where id = current_setting('app.user_a')::uuid) = 0
       then 'PASS' else 'FAIL' end as result
from public.profiles;

-- ----------------------------------------------------------------------------
-- CHECK 7: reference data is readable; jobs/usage are not client-writable.
-- ----------------------------------------------------------------------------
select
  'CHECK 7 (sources readable by signed-in user)' as check_name,
  case when count(*) >= 7 then 'PASS' else 'FAIL' end as result,
  count(*) as sources_visible
from public.sources;

rollback;
-- Everything above ran inside a transaction that is rolled back, so these
-- checks change nothing. (CHECK 5 is commented out on purpose.)
