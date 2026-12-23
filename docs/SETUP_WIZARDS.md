# Setup wizards — the 8 setup items, prepared without secrets

In the app: **Setup and extras → Setup wizards**. Each wizard has exact
steps with tick boxes (saved per workspace in the browser), one non-secret
field with plain validation, secret NAMES to save in advanced setup, and
copy buttons for the checklist and setup names. Secret values are never
typed into the app or chat.

1. Reddit / Craigslist / Telegram channels — Reddit approval; Craigslist
   paste-import works today; Telegram authorised bot only.
2. Product Hunt / Google Places / Yelp — own accounts/keys; review
   paste-import + App Store/WordPress feeds work today.
3. Connected email send (Spacemail/Gmail/Outlook) — mailbox setup + daily cap
   you set; public DNS checker verifies SPF/DMARC/DKIM/MX today.
4. Reply detection — same mailbox; reply paste-checker classifies today.
5. Telegram Lead Finder — bot code ready in
   `supabase/functions/telegram-bot/`; needs token + webhook secret +
   allow-listed chat IDs.
6. BestieConnect sync — Lead Agent side live; needs Phase 0 privacy
   approval, live URL confirmation, tasks API in BestieConnect.
7. Billing — your prices, your payment account, checkout-link checker.
8. Own domain — buy it, point DNS, verify with the live DNS checker.

Also deepened without secrets: SEO period compare + action-plan export,
monitoring inbox with re-check schedule, social search pack + YouTube
channel feed reader, anonymised-learning payload guard + consent withdraw,
browser-data purge + account deletion plan, MCP local tools + client configs.
