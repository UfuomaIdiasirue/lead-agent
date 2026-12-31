# Alerts worker (`alerts-worker` Edge Function)

Daily deadline reminders (30, 14, 7 and 1 day before) and high-priority
competitor alerts. Choices come from **Finish setup** in the app.

- Email only when **Email reminders** is ticked **and** a verified mailbox
  is connected. The email goes only to that mailbox's own address.
- Telegram only when **Telegram reminders** is ticked **and** a verified
  bot chat is connected in Finish setup (migration 0017 +
  `telegram-alerts` function). The bot token stays in Vault, server-side.
- Otherwise the alert waits as a browser reminder (when ticked and the
  browser allows notifications) or in the Finish setup alerts inbox.
- There is **no phone push**. Nothing is sent to leads.

Never paste secrets in chat. Secrets go only into Supabase Edge Function
**Secrets** and Supabase **Vault**.

## 1. Run the claim migration once

Supabase → project **lead-agent** → **SQL Editor** → run all of
`supabase/migrations/0016_alert_queue_claim.sql`.
Success says: `ON: alerts worker can claim email alerts safely`.
(Migrations 0014 and 0015 are already run; do not repeat them.)

## 2. Add the cron secret

Invent one long random text (32+ characters). Use the same value in both
places below and nowhere else:

1. Supabase → **Edge Functions** → **Secrets** → add
   `ALERTS_CRON_SECRET` with that value.
2. Supabase → **SQL Editor** → store the same value in Vault:

```sql
select vault.create_secret('PASTE_THE_SAME_VALUE_HERE', 'lead_agent_alerts_cron_secret');
```

If Vault says the name already exists, update it instead:

```sql
select vault.update_secret(
  (select id from vault.secrets where name = 'lead_agent_alerts_cron_secret'),
  'PASTE_THE_SAME_VALUE_HERE',
  'lead_agent_alerts_cron_secret'
);
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided to Edge
Functions automatically. Do not add them yourself and never put the
service-role key in the app.

## 3. Deploy the function

Dashboard way (no install):

1. Supabase → **Edge Functions** → **Deploy a new function**.
2. Name it exactly `alerts-worker`.
3. Paste `index.ts` as the entrypoint and add `lib.ts` beside it.
4. Keep **JWT verification on**, then **Deploy**.

CLI way:

```bash
supabase link --project-ref xdyvteoovelxhrhmuncy
supabase functions deploy alerts-worker
```

## 4. Schedule it daily

SQL Editor. This reuses the existing Vault service key
(`lead_agent_service_key`) from the discovery setup:

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'lead-agent-alerts-daily',
  '5 6 * * *',
  $$
  select net.http_post(
    url := 'https://xdyvteoovelxhrhmuncy.supabase.co/functions/v1/alerts-worker',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'lead_agent_service_key'),
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'lead_agent_alerts_cron_secret')
    ),
    body := '{"action":"run"}'::jsonb
  );
  $$
);
```

`5 6 * * *` is 06:05 UTC, which is 07:05 in Lagos.

## 5. Verify

```sql
select jobname, schedule, active from cron.job
where jobname = 'lead-agent-alerts-daily';

select status, channel, count(*) from public.alert_queue
group by status, channel order by status, channel;
```

Then open Lead Agent → **Finish setup**. Queued browser and inbox alerts
show in the alerts inbox; email and Telegram alerts show as sent after the run.
A second run the same day queues nothing new: duplicates are skipped.

To stop it: `select cron.unschedule('lead-agent-alerts-daily');`

Notes: free Supabase projects pause after inactivity, which also pauses
the timer. Email alerts respect the mailbox daily cap and retry on the
next run when the cap is reached.
