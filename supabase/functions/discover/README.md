# Server-side discovery (`discover` Edge Function)

Phase 2 slice 2. Runs Brave Search / Exa / Reddit (official OAuth) on
Supabase servers so API keys never reach the browser. Leads + evidence are
saved to the signed-in user's workspace only (membership checked first).
Craigslist is **not** scraped — its terms restrict automated access.

**Status honesty:** this code is in the repo and the app UI is live, but
server search only works after the one-time deploy + secrets below.
Until then the app falls back to the 13 browser sources automatically.
Scheduled runs only auto-run after the pg_cron setup at the bottom —
until then daily/weekly searches just flag as due in-app.

Never paste API keys, passwords or tokens in chat. Keys go only into
Supabase Edge Function **Secrets**.

## 1. Deploy the function

Dashboard way (no install):

1. Supabase dashboard → project **lead-agent** → **Edge Functions**.
2. **Deploy a new function** → name it exactly `discover`.
3. Paste `index.ts` as the entrypoint and add `lib.ts` beside it
   (the dashboard editor supports multiple files), then **Deploy**.

CLI way (if you have the Supabase CLI):

```bash
supabase link --project-ref xdyvteoovelxhrhmuncy
supabase functions deploy discover
```

Keep JWT verification **on** (the default; see `supabase/config.toml`).
The app sends the signed-in user's token; the function verifies it and
checks workspace membership before any write.

## 2. Add secrets (only the ones you have)

Edge Functions → **Secrets** (or `supabase secrets set NAME=value`):

| Secret | Needed for | Where to get it |
| --- | --- | --- |
| `BRAVE_API_KEY` | Brave web search | brave.com/search/api (free tier) |
| `EXA_API_KEY` | Exa web search | exa.ai dashboard (free credits) |
| `REDDIT_CLIENT_ID` + `REDDIT_CLIENT_SECRET` | Reddit | reddit.com/prefs/apps — needs Reddit API approval |
| `REDDIT_USER_AGENT` | Reddit | e.g. `web:lead-agent:0.1 (by /u/yourname)` |
| `REDDIT_USERNAME` + `REDDIT_PASSWORD` | Reddit script app | only for a "script" type app you own |
| `CRON_SECRET` | Scheduled runs | invent a long random text; same value goes in Vault below |

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` are
provided to functions automatically — do not add them yourself.

## 3. Test it

In Lead Agent → **Searches** → **Check server status**. It reports which
connectors are ready (booleans only). Then pick **Server search**, tick
Brave/Exa/Reddit, and run. If a secret is missing, that source reports
the error and the others still run.

## 4. Scheduled daily/weekly runs (optional)

This makes due saved searches run by themselves. Two parts: a secret the
function checks, and a pg_cron job that calls it.

1. Add the `CRON_SECRET` secret (step 2).
2. Supabase → **SQL Editor**, enable extensions and store the same secret
   plus the service-role key in Vault (replace the placeholders; run once):

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('PASTE_CRON_SECRET_HERE', 'lead_agent_cron_secret');
select vault.create_secret('PASTE_SERVICE_ROLE_KEY_HERE', 'lead_agent_service_key');
```

3. Schedule an hourly check; the function itself decides what is due
   (daily = 24h since last run, weekly = 7d, paused searches skipped,
   max 5 searches per call, only configured server connectors used):

```sql
select cron.schedule(
  'lead-agent-discovery-hourly',
  '7 * * * *',
  $$
  select net.http_post(
    url := 'https://xdyvteoovelxhrhmuncy.supabase.co/functions/v1/discover',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'lead_agent_service_key'),
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'lead_agent_cron_secret')
    ),
    body := '{"action":"scheduled_due"}'::jsonb
  );
  $$
);
```

4. Verify: `select * from cron.job;` and after an hour check
   `cron.job_run_details`, plus **Searches** in the app (last-run times /
   dashboard alerts show scheduled runs).

To stop it: `select cron.unschedule('lead-agent-discovery-hourly');`

Notes: free-tier projects pause after inactivity, which also pauses
cron. Scheduled runs spend Brave/Exa quota — the function caps each
source at 3 queries per search and paces requests.

## 5. The site's own daily search (grants, credits, investors and more)

This runs on the server with no AI model and no Claude credits. Every 4
hours it does 8 web searches and carries on where it stopped, so all topics
and regions are covered about once a day. Everyone signed in sees the
results as "Newly found, not checked yet" on **Grants** and **Investors
and more**.

1. Redeploy `discover` with the current `index.ts` and `lib.ts` (step 1).
2. SQL Editor: run all of `supabase/migrations/0010_daily_finds.sql`.
   The result says **ON** or **NOT ON YET**. It reuses the timer from step 4,
   so do step 4 first if it says not on yet.
3. After about 2 minutes, check:
   `select * from daily_find_runs order by started_at desc limit 5;`
   `ok` should be true. `error` says what went wrong in plain text.

4. Run all of `supabase/migrations/0011_daily_find_sources.sql`. It adds the
   extra places to look. Add or switch off places later in Table Editor,
   `daily_find_sources`. No new deploy is needed. Up to 9 active places keep
   one full lap to a day; more places make the lap longer.

5. Run all of `supabase/migrations/0012_checked_grants.sql`. It puts the
   checked grants list in the `checked_grants` table and adds Grants Radar
   LATAM, which is read from its public feed (`feed_url`) instead of searched.
   The site shows the table, and uses its built-in list if the table is missing.

Take a bad result off the site: Table Editor, `daily_finds`, tick `hidden`.
Stop it: `select cron.unschedule('lead-agent-daily-finds');`

It uses Exa's free search. If `error` shows 429 (free limit reached), the
next run retries the same search. An `EXA_API_KEY` or `BRAVE_API_KEY`
secret gives it more room. Free Supabase projects pause when nobody uses
them, and that pauses this search too.

## Exa MCP (key optional)

Verified 23 Dec 2026 at https://exa.ai/docs/get-started/exa-mcp :
hosted MCP server `https://mcp.exa.ai/mcp`; `web_search_exa` and
`web_fetch_exa` are enabled by default; no API key is needed to try
search/fetch at a free rate limit; adding the `x-api-key` header uses
your Exa plan and lifts the limit; `web_search_advanced_exa` is opt-in
and is not enabled in Lead Agent. Keyless access can return 403 on
IPv6/proxied networks and 429 at the free limit — add `EXA_API_KEY`
in Supabase secrets in either case. EU residency uses a different
host and always requires authentication; Lead Agent uses the global host.

Lead Agent calls it server-side only (JSON-RPC `tools/call`), so no key
ever reaches the browser. Redeploy this function after updating to
enable the Exa MCP source, then tick **Exa MCP** in Server search.

Config snippet for other MCP clients (Staycai / Lead Agent docs):

```json
{
  "mcpServers": {
    "exa": {
      "url": "https://mcp.exa.ai/mcp",
      "headers": { "x-api-key": "YOUR_EXA_API_KEY" }
    }
  }
}
```

Omit the headers block to try it keyless at the free rate limit.
