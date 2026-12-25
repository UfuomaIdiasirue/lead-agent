-- BestieConnect connection per workspace.
-- The BestieConnect connection key lives ONLY in Supabase Vault (encrypted at rest).
-- This table holds non-secret settings. RLS is on with NO client policies:
-- only the bestieconnect-sync Edge Function (service role) reads or writes it.
create table if not exists public.bestieconnect_connections (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  api_url text not null default 'https://bestieconnect.com/api/ext/v1',
  company_name text not null default '',
  company_id text not null default '',
  connected_by uuid references auth.users(id) on delete set null,
  connected_at timestamptz not null default now(),
  last_ok_at timestamptz
);
alter table public.bestieconnect_connections enable row level security;
-- No policies on purpose: anon/authenticated get nothing; service role bypasses RLS.

create or replace function public.bc_secret_store(p_ws uuid, p_secret text)
returns uuid language plpgsql security definer set search_path = public, vault as $$
declare v_id uuid; v_name text := 'lead-agent-bc-' || p_ws::text;
begin
  select id into v_id from vault.secrets where name = v_name;
  if v_id is null then
    v_id := vault.create_secret(p_secret, v_name, 'BestieConnect connection key (encrypted)');
  else
    perform vault.update_secret(v_id, p_secret, v_name, 'BestieConnect connection key (encrypted)');
  end if;
  return v_id;
end $$;

create or replace function public.bc_secret_read(p_ws uuid)
returns text language sql security definer set search_path = public, vault as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'lead-agent-bc-' || p_ws::text limit 1;
$$;

create or replace function public.bc_secret_delete(p_ws uuid)
returns void language sql security definer set search_path = public, vault as $$
  delete from vault.secrets where name = 'lead-agent-bc-' || p_ws::text;
$$;

revoke all on function public.bc_secret_store(uuid, text) from public, anon, authenticated;
revoke all on function public.bc_secret_read(uuid) from public, anon, authenticated;
revoke all on function public.bc_secret_delete(uuid) from public, anon, authenticated;
grant execute on function public.bc_secret_store(uuid, text) to service_role;
grant execute on function public.bc_secret_read(uuid) to service_role;
grant execute on function public.bc_secret_delete(uuid) to service_role;
