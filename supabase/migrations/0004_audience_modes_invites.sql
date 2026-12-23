-- Optional: allow audience search modes + team invites table.
-- App works without this (modes map to stored values; invites via email draft).
alter table public.searches drop constraint if exists searches_mode_check;
alter table public.searches add constraint searches_mode_check
  check (mode in ('customers','users','sellers','partners','conversations',
                  'emerging','grants','universities','communities',
                  'grant_givers','bids_tenders','campus_customers'));
create table if not exists public.workspace_invites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null, role text not null default 'member'
    check (role in ('admin','member','viewer')),
  status text not null default 'pending' check (status in ('pending','accepted','revoked')),
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (workspace_id, email)
);
alter table public.workspace_invites enable row level security;
notify pgrst, 'reload schema';
