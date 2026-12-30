-- ============================================================================
-- Lead Agent: "Applied" for grants, jobs and more, so nobody (you, a teammate
-- or an AI assistant using the site) applies for the same thing twice.
-- Run after 0012_checked_grants.sql. Safe to run again.
-- ============================================================================
create table if not exists public.applications (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind         text not null default 'grant' check (kind in ('grant','job','investor')),
  item_key     text not null,          -- the programme's own key, same as leads.dedup_key
  link_key     text,                   -- official link; empty when several programmes share it
  title        text not null,
  funder       text not null default '',
  url          text not null default '' check (url = '' or url ~ '^https?://'),
  status       text not null check (status in ('started','applied')),
  user_id      uuid references auth.users (id) on delete set null,
  started_at   timestamptz not null default now(),
  applied_at   timestamptz,
  unique (workspace_id, item_key)
);
create index if not exists idx_applications_link on public.applications (workspace_id, link_key);

-- Members read. Writing goes only through record_application below, so the
-- "already applied" check cannot be skipped. Undo is a delete.
alter table public.applications enable row level security;
drop policy if exists applications_select on public.applications;
create policy applications_select on public.applications for select to authenticated
  using (public.is_workspace_member(workspace_id));
drop policy if exists applications_delete on public.applications;
create policy applications_delete on public.applications for delete to authenticated
  using (public.can_write_workspace(workspace_id));
revoke all on public.applications from anon, authenticated;
grant select, delete on public.applications to authenticated;
grant select, insert, update, delete on public.applications to service_role;

-- Returns already = true, and changes nothing, when it was started or applied for before.
create or replace function public.record_application(
  p_workspace uuid, p_status text, p_kind text, p_item_key text, p_link_key text,
  p_title text, p_funder text, p_url text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.applications; v_already boolean := false;
begin
  if auth.uid() is null or not public.can_write_workspace(p_workspace) then
    raise exception 'permission denied for this workspace';
  end if;
  if p_status is null or p_status not in ('started','applied') or coalesce(p_item_key, '') = '' then
    raise exception 'invalid application';
  end if;
  -- One at a time per workspace, so two clicks at the same moment cannot both win.
  perform pg_advisory_xact_lock(hashtextextended('applications:' || p_workspace::text, 0));

  select * into v from public.applications
  where workspace_id = p_workspace
    and (item_key = p_item_key or (p_link_key is not null and link_key = p_link_key))
  order by (status = 'applied') desc, started_at limit 1;

  if not found then
    insert into public.applications
      (workspace_id, kind, item_key, link_key, title, funder, url, status, user_id, applied_at)
    values (p_workspace, p_kind, left(p_item_key, 300), left(p_link_key, 500), left(p_title, 300), left(coalesce(p_funder, ''), 200),
      coalesce(p_url, ''), p_status, auth.uid(), case when p_status = 'applied' then now() end)
    returning * into v;
  elsif v.status = 'started' and p_status = 'applied' then
    update public.applications set status = 'applied', applied_at = now(), user_id = auth.uid()
    where id = v.id returning * into v;
  else
    v_already := true;
  end if;

  if v.status = 'applied' and not v_already then
    update public.leads set stage = 'sent'
    where workspace_id = p_workspace and dedup_key in (p_item_key, v.item_key) and stage = 'new' and deleted_at is null;
  end if;
  return jsonb_build_object('already', v_already, 'status', v.status,
    'started_at', v.started_at, 'applied_at', v.applied_at);
end $$;
revoke all on function public.record_application(uuid, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.record_application(uuid, text, text, text, text, text, text, text) to authenticated;

notify pgrst, 'reload schema';
select 'ON: grants and jobs you apply for now move to Applied and cannot be applied for twice.' as applied_list;
