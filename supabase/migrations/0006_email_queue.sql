-- Persistent own-list email queue (up to 5000 per batch). Service-role only.
-- Run AFTER 0005. Remaining items stay queued across days until daily/provider cap allows.
alter table public.email_connections drop constraint if exists email_connections_daily_cap_check;
alter table public.email_connections add constraint email_connections_daily_cap_check
  check (daily_cap is null or (daily_cap >= 1 and daily_cap <= 5000));

create table if not exists public.email_queue_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  workspace_id uuid not null,
  status text not null default 'queued' check (status in ('queued','sending','paused','stopped','done','cap_wait')),
  total int not null default 0 check (total >= 0 and total <= 5000),
  consent boolean not null default false,
  approved boolean not null default false,
  next_run_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.email_queue_items (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.email_queue_batches(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  workspace_id uuid not null,
  email text not null,
  name text not null default '',
  company text not null default '',
  subject text not null,
  body text not null,
  status text not null default 'queued' check (status in ('queued','sending','sent','failed','skipped')),
  error text,
  attempts int not null default 0,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (batch_id, email)
);
create index if not exists email_queue_items_due_idx on public.email_queue_items(batch_id,status,created_at);
create index if not exists email_queue_batches_user_idx on public.email_queue_batches(user_id,created_at desc);
alter table public.email_queue_batches enable row level security;
alter table public.email_queue_items enable row level security;
-- No client policies: only send-email Edge Function (service role).
