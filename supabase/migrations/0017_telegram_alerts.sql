-- Telegram alerts connection. Run once in Supabase SQL Editor after 0016.
-- The bot token lives ONLY in Supabase Vault (encrypted at rest), exactly
-- like mailbox passwords (migration 0005). This table holds non-secret
-- settings. RLS is on with NO client policies: only Edge Functions using
-- the service role can read/write it, and the token is never returned to
-- the browser, shown in the app, or written to logs/reports.
create table if not exists public.telegram_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  bot_username text not null default '',
  chat_id text not null,
  secret_id uuid,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.telegram_connections enable row level security;
-- No policies on purpose: anon/authenticated get nothing; service role bypasses RLS.

create or replace function public.telegram_secret_store(p_user uuid, p_secret text)
returns uuid language plpgsql security definer set search_path = public, vault as $$
declare v_id uuid; v_name text := 'lead-agent-telegram-' || p_user::text;
begin
  select id into v_id from vault.secrets where name = v_name;
  if v_id is null then
    v_id := vault.create_secret(p_secret, v_name, 'Lead Agent Telegram bot token (encrypted)');
  else
    perform vault.update_secret(v_id, p_secret, v_name, 'Lead Agent Telegram bot token (encrypted)');
  end if;
  return v_id;
end $$;

create or replace function public.telegram_secret_read(p_user uuid)
returns text language sql security definer set search_path = public, vault as $$
  select decrypted_secret from vault.decrypted_secrets
  where name = 'lead-agent-telegram-' || p_user::text limit 1;
$$;

create or replace function public.telegram_secret_delete(p_user uuid)
returns void language sql security definer set search_path = public, vault as $$
  delete from vault.secrets where name = 'lead-agent-telegram-' || p_user::text;
$$;

revoke all on function public.telegram_secret_store(uuid, text) from public, anon, authenticated;
revoke all on function public.telegram_secret_read(uuid) from public, anon, authenticated;
revoke all on function public.telegram_secret_delete(uuid) from public, anon, authenticated;
grant execute on function public.telegram_secret_store(uuid, text) to service_role;
grant execute on function public.telegram_secret_read(uuid) to service_role;
grant execute on function public.telegram_secret_delete(uuid) to service_role;

-- Telegram becomes a first-class alert channel beside email/browser/inbox.
alter table public.alert_queue drop constraint if exists alert_queue_channel_check;
alter table public.alert_queue add constraint alert_queue_channel_check
  check (channel in ('email','telegram','browser','inbox'));

create index if not exists idx_alert_queue_telegram_due
  on public.alert_queue (channel, status, created_at)
  where channel = 'telegram';

select 'ON: Telegram alerts connection is ready' as result;
