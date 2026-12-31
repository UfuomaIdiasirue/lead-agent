-- Self-serve account deletion. Run once in Supabase SQL Editor.
-- Deletes the signed-in auth user; owned workspaces/profile cascade.
-- Shared owned workspaces block unless caller explicitly confirms.
create or replace function public.delete_my_account(p_delete_shared boolean default false)
returns void language plpgsql security definer set search_path = public, auth as $$
declare v_user uuid := auth.uid(); v_shared integer;
begin
  if v_user is null then raise exception 'You must be signed in'; end if;
  -- One deletion at a time for this user; export completeness and typed
  -- DELETE are checked in the app before this function is called.
  perform pg_advisory_xact_lock(hashtext('delete_my_account:' || v_user::text));
  select count(*) into v_shared from public.workspaces w
   where w.owner_id = v_user and exists (
     select 1 from public.workspace_members m
      where m.workspace_id = w.id and m.user_id <> v_user);
  if v_shared > 0 and not coalesce(p_delete_shared, false) then
    raise exception 'You own shared workspaces. Transfer them first or confirm deletion.';
  end if;
  insert into public.audit_log (workspace_id, user_id, action, entity, details)
  values (null, v_user, 'account_deleted', 'account', jsonb_build_object('shared_workspaces_deleted', v_shared));
  delete from auth.users where id = v_user;
end; $$;
revoke all on function public.delete_my_account(boolean) from public;
grant execute on function public.delete_my_account(boolean) to authenticated;
