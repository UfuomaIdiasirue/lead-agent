-- Deadline and monitoring alerts queue. Run once in Supabase SQL Editor.
-- Worker fills this queue; email sends only with reminder opt-in + connected mailbox.
create table if not exists public.alert_queue (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  user_id uuid,
  kind text not null check (kind in ('deadline','competitor')),
  dedupe_key text not null,
  title text not null,
  channel text not null check (channel in ('email','browser','inbox')),
  status text not null default 'queued' check (status in ('queued','setup-needed','sent','seen','failed')),
  due_at timestamptz,
  created_at timestamptz not null default now(),
  unique (workspace_id, dedupe_key)
);
create index if not exists idx_alert_queue_due on public.alert_queue (status, due_at);
alter table public.alert_queue enable row level security;
drop policy if exists alert_queue_select on public.alert_queue;
create policy alert_queue_select on public.alert_queue
  for select using (user_id = auth.uid() or exists (
    select 1 from public.workspace_members m
    where m.workspace_id = alert_queue.workspace_id and m.user_id = auth.uid()));
drop policy if exists alert_queue_insert on public.alert_queue;
create policy alert_queue_insert on public.alert_queue
  for insert with check (user_id = auth.uid());
drop policy if exists alert_queue_update on public.alert_queue;
create policy alert_queue_update on public.alert_queue
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());
