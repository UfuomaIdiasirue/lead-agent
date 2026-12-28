-- ============================================================================
-- Lead Agent: the site's own daily search (no Claude, no AI credits)
-- Finds grants, free credits, investors, accelerators, scholarships, embassy
-- grants and tenders, and shares them with every signed-in user as
-- "newly found, not checked".
--
-- Deploy the updated `discover` function first, then run this whole file once
-- in Supabase -> SQL Editor. Safe to run again. The last line says if it is on.
-- ============================================================================
create table if not exists public.daily_finds (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in
                  ('grant','credits','investor','accelerator','scholarship','embassy_grant','tender')),
  title         text not null,
  url           text not null check (url ~ '^https?://'),
  url_key       text not null unique,
  site          text not null,
  summary       text not null default '',
  amount        text,              -- copied from the page, never guessed
  deadline      date,              -- copied from the page, never guessed
  rolling       boolean not null default false,
  hidden        boolean not null default false, -- tick this to take a bad one off the site
  first_seen_at timestamptz not null default now(),
  last_seen_at  timestamptz not null default now()
);
create index if not exists idx_daily_finds_kind on public.daily_finds (kind, first_seen_at desc);

create table if not exists public.daily_find_runs (
  id          uuid primary key default gen_random_uuid(),
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  next_index  integer not null default 0,
  searched    integer not null default 0,
  seen        integer not null default 0,
  kept        integer not null default 0,
  ok          boolean,
  error       text
);
create index if not exists idx_daily_find_runs on public.daily_find_runs (started_at desc);

-- Signed-in users can read finds. Only the server can write. Run logs stay private.
alter table public.daily_finds enable row level security;
alter table public.daily_find_runs enable row level security;
drop policy if exists daily_finds_select on public.daily_finds;
create policy daily_finds_select on public.daily_finds
  for select to authenticated using (not hidden);
revoke all on public.daily_finds, public.daily_find_runs from anon, authenticated;
grant select on public.daily_finds to authenticated;
grant select, insert, update, delete on public.daily_finds, public.daily_find_runs to service_role;

-- Timer: every 4 hours, 8 searches a time, so every topic is covered about once a day.
create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
declare v_cmd text;
begin
  -- Reuse the timer that already runs saved searches, whatever names its secrets have.
  select regexp_replace(command, '(scheduled_due|daily_refresh)', 'daily_finds', 'g') into v_cmd
  from cron.job
  where command ~ '/functions/v1/discover' and command ~ '(scheduled_due|daily_refresh)'
  order by active desc, jobid desc limit 1;

  if v_cmd is null
     and (select count(distinct name) from vault.decrypted_secrets
          where name in ('lead_agent_cron_secret', 'lead_agent_service_key')) = 2 then
    v_cmd := $cmd$
      select net.http_post(
        url := 'https://xdyvteoovelxhrhmuncy.supabase.co/functions/v1/discover',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'lead_agent_service_key'),
          'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'lead_agent_cron_secret')
        ),
        body := '{"action":"daily_finds"}'::jsonb
      );
    $cmd$;
  end if;

  if v_cmd is not null then
    perform cron.schedule('lead-agent-daily-finds', '23 */4 * * *', v_cmd);
    execute v_cmd; -- first search now
  end if;
end $$;

select case when exists (select 1 from cron.job where jobname = 'lead-agent-daily-finds')
  then 'ON: the site now searches by itself. First results in about 2 minutes.'
  else 'NOT ON YET: do step 4 of supabase/functions/discover/README.md (secrets), then run this file again.'
end as daily_search;
