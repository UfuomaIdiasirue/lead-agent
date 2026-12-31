-- Alerts worker claim fields. Run once in Supabase SQL Editor after 0015.
-- Lets the worker claim an email alert before sending, so two runs can
-- never send the same alert twice. Safe to re-run.

alter table public.alert_queue
  add column if not exists attempts int not null default 0,
  add column if not exists last_error text,
  add column if not exists sent_at timestamptz,
  add column if not exists claimed_at timestamptz;

alter table public.alert_queue drop constraint if exists alert_queue_status_check;
alter table public.alert_queue add constraint alert_queue_status_check
  check (status in ('queued','sending','setup-needed','sent','seen','failed'));

-- Same alert may exist once per user in a workspace. Replace the wider
-- workspace-only unique rule from 0015 so the worker conflict target matches.
alter table public.alert_queue
  drop constraint if exists alert_queue_workspace_id_dedupe_key_key;
create unique index if not exists idx_alert_queue_user_dedupe
  on public.alert_queue (workspace_id, user_id, dedupe_key)
  where workspace_id is not null and user_id is not null;

create index if not exists idx_alert_queue_email_due
  on public.alert_queue (channel, status, created_at)
  where channel = 'email';

select 'ON: alerts worker can claim email alerts safely' as result;
