-- ============================================================================
-- Lead Agent — S0 foundation migration
-- Run this ONCE in a NEW Supabase project (separate from BestieConnect):
--   Supabase dashboard -> SQL Editor -> New query -> paste all -> Run.
-- Safe to re-run: tables/indexes use IF NOT EXISTS, policies are dropped and
-- recreated, seed data uses ON CONFLICT DO NOTHING.
--
-- Security model:
--   * Row Level Security (RLS) is enabled on EVERY table.
--   * A user can only see rows in workspaces they are a member of.
--   * 'viewer' members are read-only; owner/admin/member can write.
--   * Only workspace owners/admins manage membership.
--   * jobs / usage_events / sources / grant_programmes are written only by
--     server-side code using the service_role key (which bypasses RLS and
--     must NEVER be put in the frontend).
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- Helper: updated_at trigger
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- Core tables
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  email        text,
  country      text,
  plan         text not null default 'free',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.workspaces (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null references auth.users (id) on delete cascade,
  name           text not null check (char_length(trim(name)) between 1 and 80),
  slug           text not null unique,
  business_model text not null default 'mixed'
                 check (business_model in
                   ('b2b','b2c','c2c','b2b2c','c2b','d2c','p2p','b2g','g2b',
                    'marketplace','saas','mixed')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz
);

create table if not exists public.workspace_members (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  role         text not null default 'member'
               check (role in ('owner','admin','member','viewer')),
  invited_by   uuid references auth.users (id) on delete set null,
  joined_at    timestamptz not null default now(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (workspace_id, user_id)
);

create table if not exists public.businesses (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name         text not null check (char_length(trim(name)) between 1 and 120),
  website_url  text,
  description  text,
  icp          jsonb not null default '{}'::jsonb,
  keywords     text[] not null default '{}',
  competitors  text[] not null default '{}',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- Discovery tables (S1-ready; created now so RLS is right from day one)
-- ----------------------------------------------------------------------------
create table if not exists public.sources (
  id          uuid primary key default gen_random_uuid(),
  key         text not null unique,
  name        text not null,
  kind        text not null default 'api' check (kind in ('api','web','directory','curated')),
  access      text not null default 'free' check (access in ('free','keyed','paid')),
  terms_notes text,
  rate_limit  text,
  enabled     boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.searches (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  business_id  uuid references public.businesses (id) on delete set null,
  goal_text    text not null check (char_length(trim(goal_text)) between 1 and 500),
  mode         text not null default 'customers'
               check (mode in ('customers','users','sellers','partners',
                               'conversations','emerging','grants')),
  plan         jsonb not null default '{}'::jsonb,
  status       text not null default 'draft'
               check (status in ('draft','queued','running','done','failed')),
  is_saved     boolean not null default true,
  schedule     text check (schedule in ('daily','weekly')),
  last_run_at  timestamptz,
  budget       jsonb not null default '{}'::jsonb,
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.search_runs (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  search_id    uuid not null references public.searches (id) on delete cascade,
  status       text not null default 'queued'
               check (status in ('queued','running','done','failed','partial')),
  triggered_by text not null default 'manual' check (triggered_by in ('manual','schedule')),
  stats        jsonb not null default '{}'::jsonb,
  started_at   timestamptz,
  finished_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.jobs (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces (id) on delete cascade,
  type         text not null,
  payload      jsonb not null default '{}'::jsonb,
  status       text not null default 'queued'
               check (status in ('queued','running','done','failed')),
  attempts     integer not null default 0,
  run_after    timestamptz not null default now(),
  locked_at    timestamptz,
  error        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.leads (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references public.workspaces (id) on delete cascade,
  business_id      uuid references public.businesses (id) on delete set null,
  kind             text not null default 'organisation'
                   check (kind in ('organisation','person','opportunity')),
  name             text not null,
  website_url      text,
  domain           text,
  dedup_key        text,
  country          text,
  industry         text,
  classification   text
                   check (classification is null or classification in
                     ('active_buyer','high_intent','potential','future','user',
                      'decision_maker','influencer','seller','partner',
                      'grant','investor','accelerator')),
  stage            text not null default 'new'
                   check (stage in ('new','sent','replied','interested',
                                    'customer','not_interested')),
  score            integer check (score is null or score between 0 and 100),
  score_breakdown  jsonb not null default '{}'::jsonb,
  contact_routes   jsonb not null default '[]'::jsonb,
  metadata         jsonb not null default '{}'::jsonb,
  source_keys      text[] not null default '{}',
  first_seen_at    timestamptz not null default now(),
  last_seen_at     timestamptz not null default now(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz
);

create table if not exists public.evidence (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  lead_id       uuid not null references public.leads (id) on delete cascade,
  search_run_id uuid references public.search_runs (id) on delete set null,
  source_key    text not null,
  url           text not null,
  quote         text not null,
  signal_type   text,
  published_at  timestamptz,
  retrieved_at  timestamptz not null default now(),
  raw           jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.lead_searches (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  lead_id      uuid not null references public.leads (id) on delete cascade,
  search_id    uuid not null references public.searches (id) on delete cascade,
  run_id       uuid references public.search_runs (id) on delete set null,
  is_new       boolean not null default true,
  created_at   timestamptz not null default now(),
  unique (lead_id, search_id, run_id)
);

create table if not exists public.do_not_contact (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  match_type   text not null check (match_type in ('domain','email','name','url')),
  value        text not null,
  reason       text,
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (workspace_id, match_type, value)
);

create table if not exists public.outreach_drafts (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  lead_id      uuid not null references public.leads (id) on delete cascade,
  channel      text not null default 'email'
               check (channel in ('email','linkedin_manual','x_manual','other_manual')),
  subject      text,
  body         text not null,
  status       text not null default 'draft'
               check (status in ('draft','approved','sent_manually','discarded')),
  created_by   text not null default 'user' check (created_by in ('ai','user')),
  approved_by  uuid references auth.users (id) on delete set null,
  approved_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.feedback (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  lead_id      uuid not null references public.leads (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  label        text not null
               check (label in ('customer','interested','not_interested',
                                'wrong_audience','unqualified','competitor_user','referral')),
  note         text,
  created_at   timestamptz not null default now()
);

create table if not exists public.usage_events (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  kind          text not null check (kind in ('source_call','ai_call','email')),
  provider      text,
  units         numeric not null default 1,
  cost_usd      numeric not null default 0,
  search_run_id uuid references public.search_runs (id) on delete set null,
  created_at    timestamptz not null default now()
);

create table if not exists public.audit_log (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces (id) on delete cascade,
  user_id      uuid references auth.users (id) on delete set null,
  action       text not null,
  entity       text,
  entity_id    uuid,
  details      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);

create table if not exists public.site_analyses (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  business_id  uuid references public.businesses (id) on delete set null,
  url          text not null,
  status       text not null default 'queued'
               check (status in ('queued','running','done','failed')),
  report       jsonb not null default '{}'::jsonb,
  score        integer check (score is null or score between 0 and 100),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.grant_programmes (
  id                 uuid primary key default gen_random_uuid(),
  funder             text not null,
  programme          text not null,
  url                text not null,
  amount_text        text,
  eligible_countries text[] not null default '{}',
  eligibility        text,
  opens_at           timestamptz,
  deadline_at        timestamptz,
  status             text not null default 'unverified'
                     check (status in ('open','announced','recurring_pattern','unverified','closed')),
  last_verified_at   timestamptz,
  source_notes       text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (funder, programme, deadline_at)
);

-- ----------------------------------------------------------------------------
-- Indexes (incl. lead dedup: one row per dedup_key per workspace)
-- ----------------------------------------------------------------------------
create index if not exists idx_members_user      on public.workspace_members (user_id);
create index if not exists idx_members_workspace on public.workspace_members (workspace_id);
create index if not exists idx_businesses_ws     on public.businesses (workspace_id);
create index if not exists idx_searches_ws       on public.searches (workspace_id, created_at desc);
create index if not exists idx_runs_search       on public.search_runs (search_id, created_at desc);
create index if not exists idx_jobs_queue        on public.jobs (status, run_after) where status = 'queued';
create index if not exists idx_leads_ws_stage    on public.leads (workspace_id, stage) where deleted_at is null;
create index if not exists idx_leads_ws_score    on public.leads (workspace_id, score desc) where deleted_at is null;
create unique index if not exists uq_leads_dedup
  on public.leads (workspace_id, dedup_key)
  where dedup_key is not null and deleted_at is null;
create index if not exists idx_evidence_lead     on public.evidence (lead_id);
create unique index if not exists uq_evidence_lead_url
  on public.evidence (lead_id, url);
create index if not exists idx_lead_searches_ws  on public.lead_searches (workspace_id);
create index if not exists idx_dnc_ws            on public.do_not_contact (workspace_id);
create index if not exists idx_drafts_lead       on public.outreach_drafts (lead_id);
create index if not exists idx_feedback_lead     on public.feedback (lead_id);
create index if not exists idx_usage_ws_time     on public.usage_events (workspace_id, created_at desc);
create index if not exists idx_audit_ws_time     on public.audit_log (workspace_id, created_at desc);
create index if not exists idx_analyses_ws       on public.site_analyses (workspace_id, created_at desc);
create index if not exists idx_grants_deadline   on public.grant_programmes (deadline_at);

-- ----------------------------------------------------------------------------
-- updated_at triggers
-- ----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','workspaces','workspace_members','businesses','sources',
    'searches','search_runs','jobs','leads','evidence','do_not_contact',
    'outreach_drafts','site_analyses','grant_programmes'
  ] loop
    execute format('drop trigger if exists trg_%s_updated on public.%I', t, t);
    execute format(
      'create trigger trg_%s_updated before update on public.%I
         for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- Membership helpers (SECURITY DEFINER so policies don't recurse into RLS)
-- ----------------------------------------------------------------------------
create or replace function public.is_workspace_member(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.workspace_members
    where workspace_id = ws and user_id = auth.uid()
  );
$$;

create or replace function public.workspace_role(ws uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.workspace_members
  where workspace_id = ws and user_id = auth.uid()
  limit 1;
$$;

create or replace function public.can_write_workspace(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.workspace_role(ws) in ('owner','admin','member'), false);
$$;

create or replace function public.can_admin_workspace(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.workspace_role(ws) in ('owner','admin'), false);
$$;

-- ----------------------------------------------------------------------------
-- Auto-create profile on signup
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    new.email,
    nullif(new.raw_user_meta_data ->> 'display_name', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- Workspace creator automatically becomes its owner
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_workspace()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.workspace_members (workspace_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict (workspace_id, user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_workspace_created on public.workspaces;
create trigger on_workspace_created
  after insert on public.workspaces
  for each row execute function public.handle_new_workspace();

-- ----------------------------------------------------------------------------
-- RPC used by the app: create a workspace (slug generated, owner via trigger)
-- Runs as the caller, so RLS still applies.
-- ----------------------------------------------------------------------------
create or replace function public.create_workspace(
  p_name text,
  p_business_model text default 'mixed'
)
returns public.workspaces
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_slug text;
  v_row  public.workspaces;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to create a workspace';
  end if;
  v_slug := regexp_replace(lower(trim(p_name)), '[^a-z0-9]+', '-', 'g');
  v_slug := trim(both '-' from v_slug);
  if v_slug = '' then v_slug := 'workspace'; end if;
  v_slug := v_slug || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 6);

  insert into public.workspaces (owner_id, name, slug, business_model)
  values (auth.uid(), trim(p_name), v_slug, coalesce(p_business_model, 'mixed'))
  returning * into v_row;
  return v_row;
end;
$$;

-- ----------------------------------------------------------------------------
-- Enable RLS everywhere
-- ----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','workspaces','workspace_members','businesses','sources',
    'searches','search_runs','jobs','leads','evidence','lead_searches',
    'do_not_contact','outreach_drafts','feedback','usage_events','audit_log',
    'site_analyses','grant_programmes'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- Policies: profiles (own row, plus teammates in a shared workspace)
-- ----------------------------------------------------------------------------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = auth.uid()
    or exists (
      select 1
      from public.workspace_members mine
      join public.workspace_members theirs
        on theirs.workspace_id = mine.workspace_id
      where mine.user_id = auth.uid() and theirs.user_id = profiles.id
    )
  );

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles
  for insert to authenticated
  with check (id = auth.uid());

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- ----------------------------------------------------------------------------
-- Policies: workspaces
-- ----------------------------------------------------------------------------
drop policy if exists workspaces_select on public.workspaces;
create policy workspaces_select on public.workspaces
  for select to authenticated
  using (public.is_workspace_member(id));

drop policy if exists workspaces_insert on public.workspaces;
create policy workspaces_insert on public.workspaces
  for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists workspaces_update on public.workspaces;
create policy workspaces_update on public.workspaces
  for update to authenticated
  using (public.can_admin_workspace(id))
  with check (public.can_admin_workspace(id));

drop policy if exists workspaces_delete on public.workspaces;
create policy workspaces_delete on public.workspaces
  for delete to authenticated
  using (owner_id = auth.uid());

-- ----------------------------------------------------------------------------
-- Policies: workspace_members (members can see the roster; owner/admin manage)
-- ----------------------------------------------------------------------------
drop policy if exists members_select on public.workspace_members;
create policy members_select on public.workspace_members
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

drop policy if exists members_insert on public.workspace_members;
create policy members_insert on public.workspace_members
  for insert to authenticated
  with check (public.can_admin_workspace(workspace_id));

drop policy if exists members_update on public.workspace_members;
create policy members_update on public.workspace_members
  for update to authenticated
  using (public.can_admin_workspace(workspace_id))
  with check (public.can_admin_workspace(workspace_id));

drop policy if exists members_delete on public.workspace_members;
create policy members_delete on public.workspace_members
  for delete to authenticated
  using (public.can_admin_workspace(workspace_id) or user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- Policies: workspace-owned tables
--   select = any member; insert/update/delete = owner/admin/member (not viewer)
-- ----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'businesses','searches','search_runs','leads','evidence','lead_searches',
    'do_not_contact','outreach_drafts','site_analyses'
  ] loop
    execute format('drop policy if exists %I_select on public.%I', t, t);
    execute format(
      'create policy %I_select on public.%I for select to authenticated
         using (public.is_workspace_member(workspace_id))', t, t);
    execute format('drop policy if exists %I_insert on public.%I', t, t);
    execute format(
      'create policy %I_insert on public.%I for insert to authenticated
         with check (public.can_write_workspace(workspace_id))', t, t);
    execute format('drop policy if exists %I_update on public.%I', t, t);
    execute format(
      'create policy %I_update on public.%I for update to authenticated
         using (public.can_write_workspace(workspace_id))
         with check (public.can_write_workspace(workspace_id))', t, t);
    execute format('drop policy if exists %I_delete on public.%I', t, t);
    execute format(
      'create policy %I_delete on public.%I for delete to authenticated
         using (public.can_write_workspace(workspace_id))', t, t);
  end loop;
end $$;

-- feedback: members read; users write only their own rows
drop policy if exists feedback_select on public.feedback;
create policy feedback_select on public.feedback
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

drop policy if exists feedback_insert on public.feedback;
create policy feedback_insert on public.feedback
  for insert to authenticated
  with check (user_id = auth.uid() and public.can_write_workspace(workspace_id));

drop policy if exists feedback_update on public.feedback;
create policy feedback_update on public.feedback
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists feedback_delete on public.feedback;
create policy feedback_delete on public.feedback
  for delete to authenticated
  using (user_id = auth.uid() or public.can_admin_workspace(workspace_id));

-- jobs / usage_events: members can read; only server (service_role) writes.
-- (No insert/update/delete policies => denied for anon/authenticated.)
drop policy if exists jobs_select on public.jobs;
create policy jobs_select on public.jobs
  for select to authenticated
  using (workspace_id is not null and public.is_workspace_member(workspace_id));

drop policy if exists usage_select on public.usage_events;
create policy usage_select on public.usage_events
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

-- audit_log: members read; a user may append rows about their own actions.
drop policy if exists audit_select on public.audit_log;
create policy audit_select on public.audit_log
  for select to authenticated
  using (workspace_id is not null and public.is_workspace_member(workspace_id));

drop policy if exists audit_insert on public.audit_log;
create policy audit_insert on public.audit_log
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and workspace_id is not null
    and public.is_workspace_member(workspace_id)
  );

-- Global reference data: any signed-in user reads; only server writes.
drop policy if exists sources_select on public.sources;
create policy sources_select on public.sources
  for select to authenticated
  using (true);

drop policy if exists grants_select on public.grant_programmes;
create policy grants_select on public.grant_programmes
  for select to authenticated
  using (true);

-- ----------------------------------------------------------------------------
-- Seed the source registry (S1 free sources; terms notes to verify per source)
-- ----------------------------------------------------------------------------
insert into public.sources (key, name, kind, access, terms_notes, rate_limit) values
  ('hn_algolia',     'Hacker News (Algolia)', 'api', 'free',  'Public API; attribute source, link back to original post.', 'Fair use; cache results per search run.'),
  ('github',         'GitHub API',            'api', 'keyed', 'Public data only; read-only token server-side; respect search rate limits.', '30 search req/min authenticated.'),
  ('devto',          'Dev.to API',            'api', 'free',  'Public reads; link back to articles.', 'Fair use.'),
  ('stack_exchange', 'Stack Exchange API',    'api', 'keyed', 'Register app key; attribution required (CC BY-SA content).', '10,000 req/day with key.'),
  ('bluesky',        'Bluesky public API',    'api', 'free',  'Public posts only; respect rate limits.', 'Public AppView limits apply.'),
  ('remote_ok',      'Remote OK',             'api', 'free',  'Attribution expected; hiring signal only, label honestly.', 'Fair use.'),
  ('exa',            'Exa web search',        'api', 'paid',  'Add in S3+; check evidence-retention terms before use.', 'Per plan; free credit first.')
on conflict (key) do nothing;

-- Done. Verify with supabase/tests/rls_checks.sql after creating two accounts.
