-- Lead Agent 0002: workspace-creation fix + S1 source registry.
-- Idempotent — safe to re-run in the Supabase SQL editor.
--
-- REQUIRED: run this whole file once in Supabase Dashboard -> SQL Editor
-- (project lead-agent) if creating a workspace fails. It fixes the likely
-- causes: (1) create_workspace was SECURITY INVOKER, so INSERT..RETURNING
-- could be hidden by the member-only select policy; (2) migration 0001
-- created no table GRANTs, relying on platform defaults that may not apply
-- to SQL-editor-created tables; (3) workspaces_select did not allow the
-- owner to see their own new row. RLS isolation is unchanged: every policy
-- still scopes rows to the owner / workspace members.

-- 1) create_workspace as SECURITY DEFINER with an explicit auth check.
--    It only ever creates a workspace owned by the caller.
create or replace function public.create_workspace(
  p_name text,
  p_business_model text default 'mixed'
)
returns public.workspaces
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
  v_row  public.workspaces;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to create a workspace';
  end if;
  if char_length(trim(coalesce(p_name, ''))) not between 1 and 80 then
    raise exception 'Workspace name must be 1-80 characters';
  end if;
  v_slug := regexp_replace(lower(trim(p_name)), '[^a-z0-9]+', '-', 'g');
  v_slug := trim(both '-' from v_slug);
  if v_slug = '' then v_slug := 'workspace'; end if;
  v_slug := v_slug || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 6);

  insert into public.workspaces (owner_id, name, slug, business_model)
  values (auth.uid(), trim(p_name), v_slug, coalesce(p_business_model, 'mixed'))
  returning * into v_row;

  -- Owner membership (the trigger also does this; belt and braces).
  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_row.id, auth.uid(), 'owner')
  on conflict (workspace_id, user_id) do nothing;

  return v_row;
end;
$$;

revoke all on function public.create_workspace(text, text) from public;
grant execute on function public.create_workspace(text, text) to authenticated;

-- Membership helpers must be callable from policies as authenticated.
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.workspace_role(uuid) to authenticated;
grant execute on function public.can_write_workspace(uuid) to authenticated;
grant execute on function public.can_admin_workspace(uuid) to authenticated;

-- 2) Table privileges for the authenticated role (RLS still applies on top).
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.profiles, public.workspaces, public.workspace_members,
  public.businesses, public.searches, public.search_runs,
  public.leads, public.evidence, public.lead_searches,
  public.do_not_contact, public.outreach_drafts, public.feedback,
  public.site_analyses
to authenticated;
grant select on public.sources, public.grant_programmes,
  public.jobs, public.usage_events, public.audit_log
to authenticated;
grant insert on public.audit_log to authenticated;

-- 3) Owner can always see their own workspace (RETURNING visibility),
--    members can see workspaces they belong to. Isolation unchanged.
drop policy if exists workspaces_select on public.workspaces;
create policy workspaces_select on public.workspaces
  for select to authenticated
  using (owner_id = auth.uid() or public.is_workspace_member(id));

-- A user can always see their own membership rows (workspace loading
-- queries workspace_members by user_id before membership is proven).
drop policy if exists members_select on public.workspace_members;
create policy members_select on public.workspace_members
  for select to authenticated
  using (user_id = auth.uid() or public.is_workspace_member(workspace_id));

-- 4) S1 source registry: match what the app actually uses (free, no keys).
insert into public.sources (key, name, kind, access, terms_notes, rate_limit) values
  ('hn_algolia',     'Hacker News (Algolia)', 'api', 'free',  'Public API; attribute source, link back to original post.', 'Fair use; max 3 queries/run in S1.'),
  ('github',         'GitHub API',            'api', 'free',  'Public issues only, unauthenticated in S1; a read-only token server-side is a later upgrade.', '10 search req/min unauthenticated; max 2 queries/run.'),
  ('devto',          'Dev.to API',            'api', 'free',  'Public reads by tag; link back to articles.', 'Fair use; max 2 tags/run.'),
  ('stack_exchange', 'Stack Exchange API',    'api', 'free',  'No key in S1 (300 req/day/IP); attribution required (CC BY-SA). Register app key later for 10,000/day.', 'Max 2 queries/run.'),
  ('bluesky',        'Bluesky public API',    'api', 'free',  'Public posts only via api.bsky.app; respect rate limits.', 'Max 2 queries/run.'),
  ('remote_ok',      'Remote OK',             'api', 'free',  'Attribution: leads link back to the Remote OK posting and the source is named in the UI. Hiring signal only, labelled potential.', 'One feed fetch/run.')
on conflict (key) do update set
  name = excluded.name,
  access = excluded.access,
  terms_notes = excluded.terms_notes,
  rate_limit = excluded.rate_limit,
  enabled = true,
  updated_at = now();

create index if not exists idx_evidence_ws on public.evidence (workspace_id);
