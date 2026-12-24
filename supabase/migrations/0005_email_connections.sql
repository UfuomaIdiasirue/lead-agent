-- Per-user custom email connections (Spacemail / Titan / any SMTP).
-- The mailbox password lives ONLY in Supabase Vault (encrypted at rest).
-- This table holds non-secret settings. RLS is on with NO client policies:
-- only the send-email Edge Function (service role) can read/write it, and
-- the password is never returned to the browser.
create table if not exists public.email_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  provider text not null default 'custom',
  host text not null,
  port int not null default 465,
  security text not null default 'ssl' check (security in ('ssl','starttls')),
  username text not null,
  from_email text not null,
  from_name text not null default '',
  daily_cap int check (daily_cap is null or (daily_cap >= 1 and daily_cap <= 200)),
  sent_today int not null default 0,
  sent_day date,
  secret_id uuid,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.email_connections enable row level security;
-- No policies on purpose: anon/authenticated get nothing; service role bypasses RLS.

-- Vault helpers, callable ONLY by the service role (Edge Function).
create or replace function public.email_secret_store(p_user uuid, p_secret text)
returns uuid language plpgsql security definer set search_path = public, vault as $$
declare v_id uuid; v_name text := 'lead-agent-email-' || p_user::text;
begin
  select id into v_id from vault.secrets where name = v_name;
  if v_id is null then
    v_id := vault.create_secret(p_secret, v_name, 'Lead Agent mailbox password (encrypted)');
  else
    perform vault.update_secret(v_id, p_secret, v_name, 'Lead Agent mailbox password (encrypted)');
  end if;
  return v_id;
end $$;

create or replace function public.email_secret_read(p_user uuid)
returns text language sql security definer set search_path = public, vault as $$
  select decrypted_secret from vault.decrypted_secrets
  where name = 'lead-agent-email-' || p_user::text limit 1;
$$;

create or replace function public.email_secret_delete(p_user uuid)
returns void language sql security definer set search_path = public, vault as $$
  delete from vault.secrets where name = 'lead-agent-email-' || p_user::text;
$$;

revoke all on function public.email_secret_store(uuid, text) from public, anon, authenticated;
revoke all on function public.email_secret_read(uuid) from public, anon, authenticated;
revoke all on function public.email_secret_delete(uuid) from public, anon, authenticated;
grant execute on function public.email_secret_store(uuid, text) to service_role;
grant execute on function public.email_secret_read(uuid) to service_role;
grant execute on function public.email_secret_delete(uuid) to service_role;
