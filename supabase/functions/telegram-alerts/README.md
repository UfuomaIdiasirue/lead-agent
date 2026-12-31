# telegram-alerts (Edge Function)

Connects the owner's own Telegram bot for Lead Agent deadline and
competitor reminders. Full steps: `SETUP.md` section 11.

- Run migration `0017_telegram_alerts.sql` once (Vault helpers +
  `telegram_connections`, service-role only, no client policies).
- Deploy this function as `telegram-alerts` (`index.ts` + `lib.ts`),
  JWT verification **on**. No extra secrets to add.
- Owner presses Start on their bot, pastes the BotFather token in
  Finish setup (never in chat), leaves Chat ID blank, connects, ticks
  Telegram reminders, approves and sends one test message.
- The token is stored only in Supabase Vault (encrypted), is never
  returned to the browser, and never appears in logs or reports.
  Only the bot username and masked chat ID are shown.
- Daily sending is done by `alerts-worker`, claimed/deduped like email.
