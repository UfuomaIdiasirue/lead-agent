# telegram-bot (code ready, setup-dependent)

Public channels only, authorised bot only, private groups never scraped.

1. Create a bot with BotFather. Keep the token private.
2. In Supabase Edge Functions Secrets save (names only here, values there):
   `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` (a long random value you
   generate), `TELEGRAM_ALLOWED_CHAT_IDS` (comma-separated chat IDs you own).
3. Deploy this function, then set the Telegram webhook to its URL with the
   same secret token header.
4. Add the bot to public channels you may read. Test with one channel post
   containing buying-intent words; you should get one alert in your chat.
5. Replies are always approved by a human in Lead Agent. Nothing auto-sends
   to posters.

Status check: POST `{action:"status"}` returns booleans only.
Until secrets are saved it honestly reports `configured:false`.
