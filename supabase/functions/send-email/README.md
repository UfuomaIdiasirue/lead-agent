# send-email (connect your own email)

Any user connects their own custom mailbox in Connected accounts:
Spacemail, Titan, Gmail, Outlook or any SMTP provider. The password/app
password is verified by a login test, then stored only in Supabase Vault
(encrypted). It is never returned to the browser or stored in plain text.

One-time setup (site owner, in Supabase):
1. SQL Editor: run `supabase/migrations/0005_email_connections.sql`.
2. Edge Functions -> `send-email`: paste latest `index.ts`, keep Verify JWT ON, deploy.

Legacy owner mailbox: existing `SMTP_USER` / `SMTP_PASS` secrets still work,
but only for the user whose sign-in email matches `SMTP_USER`.

Rules enforced: signed-in workspace writer, draft approved by the user,
public recipient email only (never guessed), opt-out line, do-not-contact,
user-set daily cap, one recipient per call, no auto-send, test emails only
to yourself.
